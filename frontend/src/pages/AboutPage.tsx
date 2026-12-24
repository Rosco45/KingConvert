import React from 'react';
import { Crown, Lock, ServerOff, ShieldCheck } from 'lucide-react';

export const AboutPage: React.FC = () => {
  return (
    <div className="space-y-6 animate-fade-in">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-4">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-king-700 to-king-500 text-white shadow-md">
            <Crown className="h-7 w-7" />
          </div>
          <div>
            <h2 className="text-2xl font-bold text-slate-900 dark:text-white">KingConvert v1.0.0</h2>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Tous vos documents. Un seul convertisseur.
            </p>
          </div>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-xl bg-slate-50 p-4 dark:bg-slate-950/60">
            <Lock className="h-5 w-5 text-king-600" />
            <h3 className="mt-2 text-sm font-semibold text-slate-900 dark:text-white">
              Confidentialité absolue
            </h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Aucun document n&apos;est envoyé sur Internet. Tout reste sur votre ordinateur (127.0.0.1:8000).
            </p>
          </div>
          <div className="rounded-xl bg-slate-50 p-4 dark:bg-slate-950/60">
            <ServerOff className="h-5 w-5 text-king-600" />
            <h3 className="mt-2 text-sm font-semibold text-slate-900 dark:text-white">
              Fonctionne hors ligne
            </h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              100% gratuit, sans abonnement, sans clé API et sans dépendance cloud.
            </p>
          </div>
          <div className="rounded-xl bg-slate-50 p-4 dark:bg-slate-950/60">
            <ShieldCheck className="h-5 w-5 text-king-600" />
            <h3 className="mt-2 text-sm font-semibold text-slate-900 dark:text-white">
              Pipeline en 5 étapes
            </h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Validation binaire, isolation temporaire, conversion moteur, vérification technique et contrôle du rendu.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
