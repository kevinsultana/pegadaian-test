'use client';

import React from 'react';
import { getRoleMenuStats } from './roleMeta';

function RatioBadge({ count, max }) {
  if (count === 0) {
    return <span className="font-mono text-xs text-slate-300 tabular-nums">0 / {max}</span>;
  }
  const full = max > 0 && count >= max;
  return (
    <span
      className={`inline-block px-2 py-0.5 rounded font-mono text-[11px] font-semibold tabular-nums border ${
        full
          ? 'bg-[#edf7f1] text-[#006838] border-[#b8dfc8]'
          : 'bg-slate-100 text-slate-800 border-slate-200'
      }`}
    >
      {count} / {max}
    </span>
  );
}

export default function RoleMatrixTable({ roles, categorizedPermissions, totalMenus, onEditRole }) {
  const hoMax = categorizedPermissions.HO?.length || 0;
  const outletMax = categorizedPermissions.OUTLET?.length || 0;
  const adminMax = categorizedPermissions.ADMIN?.length || 0;
  const auditMax = categorizedPermissions.AUDIT?.length || 0;

  return (
    <div className="bg-white border border-[#e2e5e9] rounded-md overflow-hidden">
      <div className="px-4 py-3 border-b border-[#e2e5e9] bg-slate-50 flex items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">Matriks Hak Akses Menu Sistem</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Pemetaan ringkas {totalMenus} modul &amp; menu operasional pada setiap peran RBAC.
          </p>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-slate-50 border-b border-[#e2e5e9] text-[11px] text-slate-600 font-semibold uppercase tracking-wide">
              <th className="py-2.5 px-4 min-w-[200px]">Peran &amp; Kode</th>
              <th className="py-2.5 px-3 text-center whitespace-nowrap">Vault ({hoMax})</th>
              <th className="py-2.5 px-3 text-center whitespace-nowrap">Hub ({outletMax})</th>
              <th className="py-2.5 px-3 text-center whitespace-nowrap">Kontrol/Admin ({adminMax})</th>
              <th className="py-2.5 px-3 text-center whitespace-nowrap">Audit ({auditMax})</th>
              <th className="py-2.5 px-3 text-center whitespace-nowrap">Total</th>
              <th className="py-2.5 px-4 text-right whitespace-nowrap">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {roles.map((r) => {
              const stats = getRoleMenuStats(r.permissions, categorizedPermissions);
              return (
                <tr key={r.id} className="hover:bg-slate-50/70 transition-colors">
                  <td className="py-2.5 px-4">
                    <div className="font-semibold text-slate-900">{r.name}</div>
                    <div className="text-[11px] font-mono text-[#006838]">{r.code}</div>
                    <div className="text-[10px] text-slate-400 tabular-nums mt-0.5">
                      {r.userCount || 0} pengguna
                    </div>
                  </td>
                  <td className="py-2.5 px-3 text-center">
                    <RatioBadge count={stats.ho} max={hoMax} />
                  </td>
                  <td className="py-2.5 px-3 text-center">
                    <RatioBadge count={stats.outlet} max={outletMax} />
                  </td>
                  <td className="py-2.5 px-3 text-center">
                    <RatioBadge count={stats.admin} max={adminMax} />
                  </td>
                  <td className="py-2.5 px-3 text-center">
                    <RatioBadge count={stats.audit} max={auditMax} />
                  </td>
                  <td className="py-2.5 px-3 text-center font-mono font-semibold text-slate-800 tabular-nums">
                    {stats.total}/{totalMenus}
                  </td>
                  <td className="py-2.5 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => onEditRole(r)}
                      className="h-9 sm:h-8 px-2.5 bg-white hover:bg-slate-50 text-slate-700 font-medium rounded-md text-xs border border-slate-300 transition-colors"
                    >
                      Atur Menu
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
