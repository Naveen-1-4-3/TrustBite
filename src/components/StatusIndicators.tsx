import { AlertTriangle, CheckCircle2, Clock, ShieldCheck, Building2, XCircle } from 'lucide-react';
import { useApp } from '../context/AppContext';

export function FreshnessIndicator({
  status,
  daysRemaining,
}: {
  status: 'Fresh' | 'Nearing Expiry' | 'Expired';
  daysRemaining?: number;
}) {
  const { t } = useApp();

  if (status === 'Fresh') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>{t('fresh')}</span>
        {typeof daysRemaining === 'number' && (
          <span className="font-mono tabular-nums opacity-80">
            ({daysRemaining}d)
          </span>
        )}
      </span>
    );
  }

  if (status === 'Nearing Expiry') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-400">
        <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>{t('nearingExpiry')}</span>
        {typeof daysRemaining === 'number' && (
          <span className="font-mono tabular-nums opacity-85">
            ({daysRemaining}d)
          </span>
        )}
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700 dark:text-red-400">
      <XCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{t('expired')}</span>
    </span>
  );
}

export function VerificationStatusIndicator({
  status,
}: {
  status: 'VERIFIED' | 'PENDING' | 'REJECTED' | 'OVERDUE';
}) {
  const { t } = useApp();

  switch (status) {
    case 'VERIFIED':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>{t('verified')}</span>
        </span>
      );
    case 'PENDING':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-400">
          <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>{t('pending')}</span>
        </span>
      );
    case 'REJECTED':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700 dark:text-red-400">
          <XCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>{t('rejected')}</span>
        </span>
      );
    case 'OVERDUE':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700 dark:text-red-400">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>{t('overdue')}</span>
        </span>
      );
  }
}

export function SourceOriginIndicator({
  source,
}: {
  source: 'RESTAURANT_RECORDED' | 'RESTAURANT_UPLOADED' | 'INDEPENDENTLY_VERIFIED';
}) {
  const { t } = useApp();

  if (source === 'INDEPENDENTLY_VERIFIED') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-700 dark:text-sky-400">
        <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>{t('indepVerified')}</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-600 dark:text-stone-400">
      <Building2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{source === 'RESTAURANT_UPLOADED' ? t('restUploaded') : t('restRecorded')}</span>
    </span>
  );
}
