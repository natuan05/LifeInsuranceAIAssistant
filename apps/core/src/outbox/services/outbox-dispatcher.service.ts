import { Inject, Injectable, Optional, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DatabaseService } from '../../database/database.service';
import { ConversationEventService, type ChatEvent, type ChatRecipient } from '../../conversations/services/conversation-event.service';
import { RealtimeService } from '../../realtime/realtime.service';
import { TicketEventService, ticketEventTypes } from '../../tickets/services/ticket-event.service';
import { EmailNotificationService } from '../../notifications/services/email-notification.service';
import { copilotRunChanged, customerAgentRunChanged } from '../../agent/services/agent-run-state';
import { RedisBrokerClient } from './redis-broker';

const types = ['CONVERSATION_CREATED', 'HANDOFF_REQUESTED', 'HANDOFF_ACCEPTED', 'CONVERSATION_TAKEOVER_COMMITTED', 'MESSAGE_COMMITTED', 'CONVERSATION_ACCESS_REVOKED', customerAgentRunChanged];
const OUTBOX_QUEUE = 'outbox:queue';
const REALTIME_CHANNEL = 'outbox:realtime';

type BrokerJob = ChatEvent & { retryCount: number; leaseOwner: string };
type RealtimeMessage =
  | { kind: 'copilot'; event: ChatEvent }
  | { kind: 'ticket'; event: ChatEvent; recipients: string[] }
  | { kind: 'chat'; event: ChatEvent; recipients: ChatRecipient[] };

@Injectable()
export class OutboxDispatcherService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly owner: string = randomUUID();
  private readonly mode = process.env.OUTBOX_MODE ?? (process.env.REDIS_URL ? 'broker-producer' : 'in-process');
  private readonly broker = process.env.REDIS_URL ? new RedisBrokerClient(process.env.REDIS_URL) : null;
  private timer?: NodeJS.Timeout;
  private running: Promise<void> | null = null;
  private unsubscribeRealtime?: () => void;
  private stopped = false;
  constructor(
    private readonly database: DatabaseService,
    private readonly events: ConversationEventService,
    @Optional() @Inject(RealtimeService) private readonly realtime: RealtimeService | undefined,
    private readonly tickets: TicketEventService,
    @Optional() private readonly email?: EmailNotificationService,
  ) {}
  onApplicationBootstrap() {
    if (this.mode === 'worker') {
      this.running = this.runWorkerLoop().catch(() => { /* Shutdown or transient error. */ });
      return;
    }
    if (this.mode === 'broker-producer' && this.broker && this.realtime) {
      this.unsubscribeRealtime = this.broker.subscribe(REALTIME_CHANNEL, raw => {
        void this.handleRealtimeMessage(raw).catch(() => { /* Ignore malformed or transient realtime frame. */ });
      });
    }
    this.timer = setInterval(() => { if (!this.running && !this.stopped) { this.running = this.tick().catch(() => { /* DB unavailable: retry on next bounded tick; no payload logs. */ }).finally(() => { this.running = null; }); } }, 500);
    this.timer.unref();
  }
  private async handleRealtimeMessage(raw: string) {
    if (!this.realtime) return;
    const msg = JSON.parse(raw) as RealtimeMessage;
    if (msg.kind === 'copilot') await this.realtime.publishCopilot(msg.event);
    else if (msg.kind === 'ticket') await this.realtime.publishTicket(msg.event, msg.recipients);
    else if (msg.kind === 'chat') await this.realtime.publishChat(msg.event, msg.recipients);
  }
  private async runWorkerLoop() {
    while (!this.stopped && this.broker) {
      try {
        const raw = await this.broker.brpop(OUTBOX_QUEUE, 5);
        if (!raw) continue;
        const job = JSON.parse(raw) as BrokerJob;
        await this.process(job, job.leaseOwner);
      } catch {
        if (!this.stopped) await new Promise(resolve => { const t = setTimeout(resolve, 1000); t.unref(); });
      }
    }
  }
  async claim(): Promise<Array<ChatEvent & { retryCount: number }>> {
    return this.database.prisma.$queryRaw`
      WITH due AS (
        SELECT id FROM business.outbox_events WHERE ((aggregate_type='CONVERSATION'
          AND event_type IN ('CONVERSATION_CREATED','HANDOFF_REQUESTED','HANDOFF_ACCEPTED','CONVERSATION_TAKEOVER_COMMITTED','MESSAGE_COMMITTED','CONVERSATION_ACCESS_REVOKED',${copilotRunChanged},${customerAgentRunChanged}))
          OR (aggregate_type='TICKET' AND event_type IN ('TICKET_CREATED','TICKET_ACCEPTED','TICKET_STATUS_CHANGED')))
          AND ((status='PENDING' AND next_attempt_at<=NOW()) OR (status='PROCESSING' AND (lease_expires_at IS NULL OR lease_expires_at<=NOW())))
        ORDER BY next_attempt_at,id FOR UPDATE SKIP LOCKED LIMIT 20
      ) UPDATE business.outbox_events e SET status='PROCESSING',lease_owner=${this.owner},
        lease_expires_at=NOW()+INTERVAL '30 seconds',retry_count=e.retry_count+1
        FROM due WHERE e.id=due.id RETURNING e.id,e.aggregate_id AS "aggregateId",e.event_type AS "eventType",e.retry_count AS "retryCount"`;
  }
  async tick() {
    for (const event of await this.claim()) {
      if (this.mode === 'broker-producer' && this.broker) {
        try {
          await this.broker.rpush(OUTBOX_QUEUE, JSON.stringify({ ...event, leaseOwner: this.owner }));
          continue;
        } catch {
          // Broker unavailable: process in-process so outbox delivery never stalls.
        }
      }
      await this.process(event);
    }
  }
  private async emitRealtime(msg: RealtimeMessage) {
    if (this.mode === 'worker' && this.broker) {
      await this.broker.publish(REALTIME_CHANNEL, JSON.stringify(msg));
      return;
    }
    if (!this.realtime) return;
    if (msg.kind === 'copilot') await this.realtime.publishCopilot(msg.event);
    else if (msg.kind === 'ticket') await this.realtime.publishTicket(msg.event, msg.recipients);
    else await this.realtime.publishChat(msg.event, msg.recipients);
  }
  async process(event: ChatEvent & { retryCount: number }, owner: string = this.owner) {
      if (event.eventType !== copilotRunChanged && !types.includes(event.eventType) && !ticketEventTypes.some(type => type === event.eventType)) return;
      // Renew before each bounded handler in the batch. Never hold a row lock across WS work.
      const lease = await this.database.prisma.outboxEvent.updateMany({ where: { id: event.id, status: 'PROCESSING', leaseOwner: owner }, data: { leaseExpiresAt: new Date(Date.now() + 30000) } });
      if (!lease.count) return;
      let renewing = false, lost = false;
      const renew = setInterval(() => {
        if (renewing) return;
        renewing = true;
        void this.database.prisma.outboxEvent.updateMany({ where: { id: event.id, status: 'PROCESSING', leaseOwner: owner },
          data: { leaseExpiresAt: new Date(Date.now() + 30000) } }).then(result => { if (!result.count) lost = true; }).catch(() => { lost = true; }).finally(() => { renewing = false; });
      }, 10000);
      renew.unref();
      try {
        if (event.eventType === copilotRunChanged) {
          await this.emitRealtime({ kind: 'copilot', event });
        } else if (ticketEventTypes.some(type => type === event.eventType)) {
          const recipients = await this.tickets.route(event);
          if (lost) return;
          await this.emitRealtime({ kind: 'ticket', event, recipients });
          await this.dispatchTicketEmail(event);
        } else {
          const recipients = await this.events.route(event);
          if (lost) return;
          await this.emitRealtime({ kind: 'chat', event, recipients });
        }
        await this.database.prisma.outboxEvent.updateMany({ where: { id: event.id, leaseOwner: owner, status: 'PROCESSING' },
          data: { status: 'PUBLISHED', leaseOwner: null, leaseExpiresAt: null, lastError: null } });
      } catch {
        const exhausted = event.retryCount >= 8;
        const delay = Math.min(60, 2 ** Math.min(6, event.retryCount - 1)) * 1000 + Math.floor(Math.random() * 250);
        await this.database.prisma.outboxEvent.updateMany({ where: { id: event.id, leaseOwner: owner, status: 'PROCESSING' },
          data: { status: exhausted ? 'FAILED_DLQ' : 'PENDING', nextAttemptAt: new Date(Date.now() + delay), lastError: 'DISPATCH_FAILED', leaseOwner: null, leaseExpiresAt: null } });
      } finally { clearInterval(renew); }
  }

  private async dispatchTicketEmail(event: ChatEvent): Promise<void> {
    if (!this.email) {
      return;
    }
    if (event.eventType !== 'TICKET_CREATED' && event.eventType !== 'TICKET_ACCEPTED') {
      return;
    }
    const ticket = await this.database.prisma.supportTicket.findUnique({
      where: { id: event.aggregateId },
      include: {
        customer: {
          include: {
            user: { select: { email: true } },
          },
        },
        staff: {
          select: { fullName: true },
        },
      },
    });

    if (!ticket || !ticket.customer?.user?.email) {
      return;
    }

    const email = ticket.customer.user.email;
    const customerName = ticket.customer.fullName;

    if (event.eventType === 'TICKET_CREATED') {
      await this.email.sendTicketCreated({
        to: email,
        customerName,
        ticketCode: ticket.ticketCode,
        ticketTitle: ticket.title,
        ticketId: ticket.id,
        createdAt: ticket.createdAt,
      });
    } else if (event.eventType === 'TICKET_ACCEPTED') {
      await this.email.sendTicketAccepted({
        to: email,
        customerName,
        ticketCode: ticket.ticketCode,
        ticketTitle: ticket.title,
        ticketId: ticket.id,
        staffName: ticket.staff?.fullName,
      });
    }
  }

  async onModuleDestroy() {
    this.stopped = true; clearInterval(this.timer);
    this.unsubscribeRealtime?.();
    if (this.running) await Promise.race([this.running, new Promise(resolve => { const timer = setTimeout(resolve, 5000); timer.unref(); })]);
  }
}
