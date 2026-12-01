BEGIN;

-- Ticket drafts proposed by the Agent (PROPOSE_TICKET in an accepted RESULT). Core creates the draft in the same
-- transaction that accepts the event; manual/browser drafts keep every column below NULL.
ALTER TABLE business.ticket_drafts
    ADD COLUMN handoff_payload jsonb,
    ADD COLUMN source_message_id uuid,
    ADD COLUMN source_event_id uuid,
    ADD COLUMN source_action_index integer;

ALTER TABLE business.ticket_drafts
    ADD CONSTRAINT ticket_drafts_source_message_id_fkey FOREIGN KEY (source_message_id) REFERENCES business.messages(id) ON DELETE RESTRICT,
    ADD CONSTRAINT ticket_drafts_agent_source_complete CHECK (
        (source_event_id IS NULL) = (source_action_index IS NULL)
        AND (source_event_id IS NULL) = (source_message_id IS NULL)
        AND (source_event_id IS NULL OR handoff_payload IS NOT NULL)),
    ADD CONSTRAINT ticket_drafts_source_action_index_nonnegative CHECK (source_action_index IS NULL OR source_action_index >= 0);

CREATE UNIQUE INDEX ticket_drafts_source_event_id_source_action_index_key ON business.ticket_drafts(source_event_id, source_action_index);
CREATE INDEX ticket_drafts_source_message_id_idx ON business.ticket_drafts(source_message_id);

COMMIT;
