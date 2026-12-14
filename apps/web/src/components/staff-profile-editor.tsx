'use client';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { AuthError, me } from '@/lib/auth-api';
import { realtimeEvent } from '@/lib/realtime';
import { staffProfile, updateStaffProfile, type StaffProfile } from '@/lib/staff-profile-api';
import { useLanguage } from './language-provider';
export function StaffProfileEditor({ actorId }: {
    actorId: string;
}) {
    const { t } = useLanguage();
    const tRef = useRef(t);
    useEffect(() => { tRef.current = t; }, [t]);
    const router = useRouter();
    const [profile, setProfile] = useState<StaffProfile | null>(null);
    const [editing, setEditing] = useState(false);
    const [pending, setPending] = useState(false);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [success, setSuccess] = useState('');
    const [fullName, setFullName] = useState('');
    const [phone, setPhone] = useState('');
    const [reload, setReload] = useState(0);
    const [conflict, setConflict] = useState(false);
    const editButton = useRef<HTMLButtonElement>(null);
    const nameInput = useRef<HTMLInputElement>(null);
    const errorMessage = useRef<HTMLParagraphElement>(null);
    const focusAfterReload = useRef(false);
    useEffect(() => {
        const controller = new AbortController();
        staffProfile(AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]))
            .then(({ staff }) => { setProfile(staff); setFullName(staff.fullName); setPhone(staff.phone ?? ''); })
            .catch(failure => {
            if (controller.signal.aborted)
                return;
            if (failure instanceof AuthError && (failure.status === 401 || failure.status === 403)) {
                setProfile(null);
                router.replace('/staff/login');
                return;
            }
            setError(tRef.current('staffProfile.loadError'));
        }).finally(() => { if (!controller.signal.aborted)
            setLoading(false); });
        return () => controller.abort();
    }, [actorId, reload, router]);
    useEffect(() => { if (editing)
        nameInput.current?.focus(); }, [editing]);
    useEffect(() => {
        if (focusAfterReload.current && !editing && !pending && !loading && profile) {
            focusAfterReload.current = false;
            editButton.current?.focus();
        }
    }, [editing, pending, loading, profile]);
    useEffect(() => { if (error && !loading) errorMessage.current?.focus(); }, [error, loading]);
    function cancel() {
        if (pending || !profile) return;
        focusAfterReload.current = true;
        setEditing(false); setError(''); setConflict(false);
        setFullName(profile.fullName); setPhone(profile.phone ?? '');
    }
    function retry() {
        focusAfterReload.current = true;
        setLoading(true);
        setError('');
        setSuccess('');
        setConflict(false);
        setEditing(false);
        setReload(value => value + 1);
    }
    async function save(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (pending || !profile || conflict)
            return;
        const name = fullName.trim(), number = phone.trim();
        setError('');
        setSuccess('');
        if (!name || Array.from(name).length > 255 || /\p{Cc}/u.test(name)) {
            setError(t('staffProfile.nameValidation'));
            return;
        }
        if (number && !/^\+?[0-9]{7,15}$/.test(number)) {
            setError(t('staffProfile.phoneValidation'));
            return;
        }
        setPending(true);
        try {
            const session = await me();
            if (session.actor.id !== actorId || session.actor.role !== 'STAFF') {
                setProfile(null);
                router.replace('/staff/login');
                return;
            }
            const { staff } = await updateStaffProfile({ fullName: name, phone: number || null, expectedUpdatedAt: profile.updatedAt }, session.csrfToken);
            setProfile(staff);
            setFullName(staff.fullName);
            setPhone(staff.phone ?? '');
            focusAfterReload.current = true;
            setEditing(false);
            setSuccess(t('staffProfile.updated'));
            window.dispatchEvent(new Event(realtimeEvent));
        }
        catch (failure) {
            if (failure instanceof AuthError && failure.status === 401) {
                setProfile(null);
                router.replace('/staff/login');
                return;
            }
            if (failure instanceof AuthError && failure.status === 409) {
                setConflict(true);
                setError(t('staffProfile.conflictError'));
            }
            else
                setError(failure instanceof AuthError && failure.status === 400 ? t('staffProfile.badRequestError')
                    : failure instanceof AuthError ? failure.message : t('staffProfile.unknownError'));
        }
        finally {
            setPending(false);
        }
    }
    if (loading)
        return <div className={"tw:[padding:0_24px_24px] tw:grid tw:gap-[14px] tw:[&:is(input,button):focus-visible]:[outline:2px_solid_#2563eb] tw:[&:is(input,button):focus-visible]:[outline-offset:3px]"} role="status">{t('staffProfile.loading')}</div>;
    if (!profile)
        return <div className={"tw:[padding:0_24px_24px] tw:grid tw:gap-[14px] tw:[&:is(input,button):focus-visible]:[outline:2px_solid_#2563eb] tw:[&:is(input,button):focus-visible]:[outline-offset:3px]"}><p ref={errorMessage} tabIndex={-1} role="alert" className={"tw:[padding:10px] tw:rounded-[6px] tw:bg-[#fef2f2] tw:text-[#b42318] tw:text-[11px] tw:leading-[19px]"}>{error || t('staffProfile.unavailable')}</p><button className={"tw:flex tw:w-full tw:items-center tw:justify-between tw:gap-[12px] tw:[padding:10px_12px] tw:bg-white tw:[border:1px_solid_#dbe3ef] tw:rounded-[7px] tw:text-[#334155] tw:font-[inherit] tw:text-[12px] tw:[&:hover]:bg-[#f8fafc] tw:[&:hover]:[border-color:#bfdbfe] tw:[&:hover]:text-[#2563eb] tw:[&[hidden]]:hidden"} onClick={retry}>{t('common.tryAgain')}</button></div>;
    return <div className={"tw:[padding:0_24px_24px] tw:grid tw:gap-[14px] tw:[&:is(input,button):focus-visible]:[outline:2px_solid_#2563eb] tw:[&:is(input,button):focus-visible]:[outline-offset:3px]"}>
    {editing ? <form onSubmit={save} onKeyDown={event => { if (event.key === 'Escape' && !pending) { event.preventDefault(); cancel(); } }} aria-label={t('staffProfile.editTitle')} aria-busy={pending}>
      <fieldset disabled={pending} className={"tw:grid tw:gap-[10px] tw:border-0 tw:p-0 tw:m-0 tw:min-w-0 tw:[&_legend]:text-[14px] tw:[&_legend]:font-semibold tw:[&_legend]:mb-[16px] tw:[&_label]:text-[12px] tw:[&_label]:font-medium tw:[&_label_span]:text-[12px] tw:[&_label_span]:text-[#64748b] tw:[&_label_span]:leading-[20px] tw:[&_p]:text-[12px] tw:[&_p]:text-[#64748b] tw:[&_p]:leading-[20px] tw:[&_input]:w-full tw:[&_input]:min-w-0 tw:[&_input]:[box-sizing:border-box] tw:[&_input]:[padding:11px_12px] tw:[&_input]:[border:1px_solid_#cbd5e1] tw:[&_input]:rounded-[7px] tw:[&_input]:font-[inherit] tw:[&_input]:text-[14px] tw:[&_input]:bg-white tw:[&_input]:text-[#0f172a] tw:[&_input]:[caret-color:#2563eb] tw:[&:disabled]:opacity-70"}>
        <legend>{t('staffProfile.editTitle')}</legend>
        <label htmlFor="staff-full-name">{t('auth.fullName')}</label>
        <input ref={nameInput} id="staff-full-name" name="fullName" autoComplete="name" required maxLength={255} value={fullName} onChange={event => setFullName(event.target.value)}/>
        <label htmlFor="staff-phone">{t('staffProfile.phoneNumber')} <span>{t('common.optional')}</span></label>
        <input id="staff-phone" name="phone" type="tel" autoComplete="tel" maxLength={16} aria-describedby="staff-phone-help" value={phone} onChange={event => setPhone(event.target.value)}/>
        <p id="staff-phone-help">{t('staffProfile.phoneHelp')}</p>
        <button className={"tw:w-full tw:justify-center tw:[padding:11px_14px] tw:rounded-[7px] tw:bg-[#2563eb] tw:text-white tw:text-[12px] tw:font-medium tw:mt-[10px] tw:[&:hover]:bg-[#1d4ed8] tw:[&:disabled]:opacity-60 tw:[&:disabled]:cursor-wait"} disabled={pending || conflict || (fullName.trim() === profile.fullName && (phone.trim() || null) === profile.phone)}>{pending ? t('staffProfile.saving') : t('staffProfile.save')}</button>
        <button type="button" className={"tw:flex tw:justify-center tw:w-full tw:mt-[10px] tw:[padding:8px] tw:text-[#64748b] tw:text-[12px] tw:rounded-[6px] tw:[&:hover]:bg-[#f8fafc] tw:[&:hover]:text-[#334155]"} onClick={cancel}>{t('common.cancel')}</button>
      </fieldset>
    </form> : <><dl className={"tw:grid tw:[grid-template-columns:1fr_1fr] tw:gap-[26px_24px] tw:[&>div]:min-w-0 tw:[&_dt]:text-[11px] tw:[&_dt]:text-[#64748b] tw:[&_dt]:mb-[7px] tw:[&_dd]:text-[12.5px] tw:[&_dd]:leading-[21px] tw:[&_dd]:[overflow-wrap:anywhere] tw:max-[600px]:[grid-template-columns:1fr] tw:max-[600px]:gap-[18px] tw:[padding:0_0_6px]"}><div><dt>{t('staffProfile.phoneNumber')}</dt><dd>{profile.phone || t('common.notProvided')}</dd></div><div><dt>{t('staffProfile.department')}</dt><dd>{profile.department || t('common.notProvided')}</dd></div></dl><button ref={editButton} className={"tw:flex tw:w-full tw:items-center tw:justify-between tw:gap-[12px] tw:[padding:10px_12px] tw:bg-white tw:[border:1px_solid_#dbe3ef] tw:rounded-[7px] tw:text-[#334155] tw:font-[inherit] tw:text-[12px] tw:[&:hover]:bg-[#f8fafc] tw:[&:hover]:[border-color:#bfdbfe] tw:[&:hover]:text-[#2563eb] tw:[&[hidden]]:hidden"} onClick={() => { setError(''); setSuccess(''); setEditing(true); }}>{t('staffProfile.editTitle')}</button></>}
    {error && <p ref={errorMessage} tabIndex={-1} role="alert" className={"tw:[padding:10px] tw:rounded-[6px] tw:bg-[#fef2f2] tw:text-[#b42318] tw:text-[11px] tw:leading-[19px]"}>{error}</p>}
    {conflict && <button className={"tw:flex tw:w-full tw:items-center tw:justify-between tw:gap-[12px] tw:[padding:10px_12px] tw:bg-white tw:[border:1px_solid_#dbe3ef] tw:rounded-[7px] tw:text-[#334155] tw:font-[inherit] tw:text-[12px] tw:[&:hover]:bg-[#f8fafc] tw:[&:hover]:[border-color:#bfdbfe] tw:[&:hover]:text-[#2563eb] tw:[&[hidden]]:hidden"} onClick={retry}>{t('staffProfile.reloadAndDiscard')}</button>}
    {success && <p role="status" className={"tw:[padding:10px] tw:text-[#047857] tw:bg-[#ecfdf5] tw:rounded-[6px] tw:text-[12px] tw:leading-[20px]"}>{success}</p>}
  </div>;
}
