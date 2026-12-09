import React from 'react';
import {
  Box,
  Clock,
  Database,
  FileSpreadsheet,
  ShieldCheck,
  Truck,
} from 'lucide-react';
import { createT, type Lang } from '../../i18n/translations';

export interface UserManualPageProps {
  lang: Lang;
}

export const UserManualPage: React.FC<UserManualPageProps> = ({ lang }) => {
  const t = createT(lang);

  const steps = [
    { num: '1', title: t('step1Title'), desc: t('step1Desc'), icon: Box },
    { num: '2', title: t('step2Title'), desc: t('step2Desc'), icon: Database },
    {
      num: '3',
      title: t('step3Title'),
      desc: t('step3Desc'),
      icon: FileSpreadsheet,
    },
    { num: '4', title: t('step4Title'), desc: t('step4Desc'), icon: Clock },
    { num: '5', title: t('step5Title'), desc: t('step5Desc'), icon: Truck },
  ];

  return (
    <section className="mx-auto max-w-4xl space-y-4">
      <div className="panel-card overflow-hidden">
        <div className="panel-header">
          <span>{t('manualTitle')}</span>
        </div>
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {steps.map((s) => {
            const Icon = s.icon;
            return (
              <div key={s.num} className="flex items-start gap-3 p-4">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-600 text-white">
                  <Icon className="h-4 w-4" />
                </span>
                <div>
                  <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                    {s.title}
                  </div>
                  <div className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                    {s.desc}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="panel-card overflow-hidden">
        <div className="panel-header">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
            <span>{t('manualRulesTitle')}</span>
          </span>
        </div>
        <ul className="list-disc space-y-1.5 py-3.5 pr-4 pl-8 text-xs text-slate-700 dark:text-slate-300">
          <li>{t('rulePalletDim')}</li>
          <li>{t('ruleTruckLayout')}</li>
          <li>{t('ruleOutwardLabel')}</li>
        </ul>
      </div>
    </section>
  );
};
