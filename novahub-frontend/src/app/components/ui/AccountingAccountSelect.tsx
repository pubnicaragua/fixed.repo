import { useEffect, useState } from 'react';
import { accountsService } from '../../services/finanzas.service';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './select';
import { Combobox } from './Combobox';

type AccountingAccountSelectProps = {
  value?: string;
  onChange: (value: string) => void;
  label?: string;
  placeholder?: string;
  required?: boolean;
  assetOnly?: boolean;
  incomeOnly?: boolean;
  disabled?: boolean;
  searchable?: boolean;
};

const ACCOUNT_TYPE_LABELS: Record<string, string> = {
  ASSET: 'Activo',
  LIABILITY: 'Pasivo',
  EQUITY: 'Capital',
  INCOME: 'Ingreso',
  EXPENSE: 'Gasto',
};

export function AccountingAccountSelect({
  value,
  onChange,
  label = 'Cuenta contable',
  placeholder = 'Seleccionar cuenta contable',
  required = true,
  assetOnly = false,
  incomeOnly = false,
  disabled = false,
  searchable = false,
}: AccountingAccountSelectProps) {
  const [accounts, setAccounts] = useState<any[]>([]);

  useEffect(() => {
    let active = true;
    accountsService.getAll({ page: 1, pageSize: 500 }).then((response: any) => {
      const items = response?.data ?? response?.items ?? response;
      if (!active) return;
      const normalized = Array.isArray(items) ? items : [];
      setAccounts(normalized.filter((account) => {
        const type = String(account.type || '').toUpperCase();
        if (assetOnly) return type === 'ASSET';
        if (incomeOnly) return type === 'INCOME';
        return true;
      }));
    }).catch(() => { if (active) setAccounts([]); });
    return () => { active = false; };
  }, [assetOnly, incomeOnly]);

  const options = accounts.map((account) => {
    const type = String(account.type || '').toUpperCase();
    const isUsable = account.isActive !== false
      && account.acceptsPostings !== false
      && account.allowManualEntry !== false;
    const statusLabel = account.isActive === false ? 'Inactiva' : 'Activa';
    const usabilityLabel = isUsable ? '' : ' · No acepta registros';

    return {
      value: String(account.id),
      label: `${account.code} · ${account.name} · ${ACCOUNT_TYPE_LABELS[type] || type || 'Sin tipo'} · ${statusLabel}${usabilityLabel}`,
      disabled: !isUsable,
    };
  });

  return (
    <div className="min-w-0">
      <p className="mb-1 text-[10px] font-black uppercase tracking-widest text-muted-foreground">
        {label}{required && <span className="text-destructive" aria-hidden="true"> *</span>}
      </p>
      {searchable ? (
        <Combobox
          options={options}
          value={value || ''}
          onChange={onChange}
          disabled={disabled}
          ariaLabel={label}
          placeholder={placeholder}
          searchPlaceholder="Buscar por código o nombre..."
          emptyMessage="No se encontraron cuentas."
          contentClassName="w-[min(28rem,calc(100vw-3rem))]"
        />
      ) : (
        <Select value={value || ''} onValueChange={onChange} disabled={disabled}>
          <SelectTrigger className="h-8 text-xs">
            <SelectValue placeholder={placeholder} />
          </SelectTrigger>
          <SelectContent>
            {options.map((option) => (
              <SelectItem key={option.value} value={option.value} disabled={option.disabled}>{option.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </div>
  );
}
