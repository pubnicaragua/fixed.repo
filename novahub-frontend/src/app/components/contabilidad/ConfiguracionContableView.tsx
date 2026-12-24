import { Table } from "@/app/components/ui/table";
import { Fragment, useState, useEffect, useMemo, useCallback, useRef, useSyncExternalStore } from 'react'
import { motion } from 'motion/react'
import {
  Settings2, Save, Building2, Upload, FileDown, RefreshCw,
  Loader2, CheckCircle2, Globe, DollarSign,
  FileSpreadsheet, Link2, BookOpen, Eye, X,
  Plus, Info, Trash2,
  FileText, Receipt, Package, Wallet,
  Users, BarChart3, RotateCcw, Undo2, Network, ArrowLeftRight, Landmark, Sparkles, GitBranch,
  Search, Check,
} from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card'
import { Button } from '../ui/button'
import { Input } from '../ui/input'
import { Badge } from '../ui/badge'
import { Switch } from '../ui/switch'
import { ConfiguracionConciliacionCard } from '../ventas/ConfiguracionConciliacionCard'
import { CostCentersDialog } from './CostCentersDialog'
import { useAccountLinkSettings } from './AccountLinking'
import { HorizontalTableScroller } from '../ui/HorizontalTableScroller'
import { SalesLineIncomeSettings } from './SalesLineIncomeSettings'
import { Label } from '../ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select'
import { Tooltip, TooltipContent, TooltipTrigger } from '../ui/tooltip'
import { Combobox } from '../ui/Combobox'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog'
import { cn } from '../ui/utils'
import { toast } from '@/app/services/toast'
import { beginNotificationAction, completeNotificationAction, failNotificationAction } from '../../services/notification-action-coordinator'
import { ChevronDown, ChevronUp, ChevronsLeft, ChevronLeft, ChevronRight, ChevronsRight } from 'lucide-react'
import { BankAccountsView } from './BankAccountsView'
import { TaxCatalogView } from './TaxCatalogView'
import { ActividadModulosView } from './ActividadModulosView'
import { IntegrityCheckPanel } from './IntegrityCheckPanel'
import { contabilidadService, type AccountMappingPatch } from '../../services/contabilidad.service'
import { customersService } from '../../services/ventas.service'
import { CHART_ACCOUNT_CSV_HEADERS, csvRowsToText, downloadXlsx, templateRows } from '../../utils/chartOfAccountsCsv'
import { accountingList, useAccountingQuery } from '../../hooks/useAccountingQuery'
import { useAuth } from '../../contexts/AuthContext'
import { useSalesGeneralSettings } from '../../hooks/useSalesGeneralSettings'
import { todayIso } from '../../utils/dateFormat'
import { formatCurrencyAmount, formatQuantityNumber } from '../../utils/currency'
import { useEnabledTenantFeatures } from '../../hooks/useEnabledTenantFeatures'
import { isEnterpriseModuleInFamily } from '../../constants/enterpriseModules'

const INDUSTRIES = [
  { value: 'RETAIL', label: 'Comercio Minorista' },
  { value: 'TECHNOLOGY', label: 'Tecnología' },
  { value: 'SERVICES', label: 'Servicios' },
  { value: 'MANUFACTURING', label: 'Manufactura' },
  { value: 'CONSTRUCTION', label: 'Construcción' },
  { value: 'AGRICULTURE', label: 'Agricultura' },
  { value: 'HEALTHCARE', label: 'Salud' },
  { value: 'EDUCATION', label: 'Educación' },
  { value: 'HOSPITALITY', label: 'Hostelería' },
  { value: 'RESTAURANT', label: 'Restaurante' },
  { value: 'HOTEL', label: 'Hotel' },
  { value: 'REAL_ESTATE', label: 'Bienes Raíces' },
  { value: 'TRANSPORTATION', label: 'Transporte' },
  { value: 'ARCHITECTURE', label: 'Arquitectura' },
  { value: 'OTHER', label: 'Otros' },
]

const CURRENCIES = ['NIO', 'USD']
const HR_ACCOUNT_CODES = new Set([
  '1120', '2200', '2210', '2220', '2300', '2400', '2410', '2420', '2430', '2500',
  '5100', '5110', '5120', '5130', '5140', '5150', '5160', '5170', '5180', '5600', '5700',
])

type AccountInfo = {
  id: string
  code: string
  name: string
  type: string
  subtype?: string
  detailType?: string
  parentId?: string | null
  isLeaf?: boolean
  isActive?: boolean
  acceptsPostings?: boolean
}

type ModuleField = {
  key: string
  label: string
  side: 'debit' | 'credit' | 'both'
  description: string
  defaultCode: string
  defaultName: string
  defaultType: 'ASSET' | 'LIABILITY' | 'EQUITY' | 'INCOME' | 'EXPENSE'
  /** Acepta cualquier tipo de cuenta (el contador decide). */
  anyType?: boolean
}

type AccountSuggestion = { accountId: string; code: string; name: string; score: number; reason: string; autoSelect?: boolean; confidence?: 'CLEAR' | 'AMBIGUOUS' | 'POSSIBLE' }
type SuggestedAccountsResponse = {
  mappings?: Record<string, Record<string, {
    configuredCode?: string | null
    configuredValid?: boolean | null
    configuredReason?: string | null
    expectedType?: string
    postingSides?: Array<'DEBIT' | 'CREDIT'>
    role?: string
    suggested?: boolean
    matches?: AccountSuggestion[]
  } | null>>
}

const postingSideLabel = (side: ModuleField['side']) => side === 'both' ? 'Debe y haber' : side === 'debit' ? 'Debe' : 'Haber'

const BUILTIN_MODULES: { id: string; label: string; icon: typeof FileText; description: string; fields: ModuleField[] }[] = [
  {
    id: 'invoice', label: 'Facturas de Venta', icon: FileText,
    description: 'Al reconocer la venta, un solo asiento conserva el total: cobro o CxC, IVA y salida de inventario; el costo reduce Ingresos por Ventas',
    fields: [
      { key: 'income', label: 'Ingresos', side: 'credit', description: 'Se acredita el subtotal sin IVA menos el costo real del inventario vendido', defaultCode: '4000', defaultName: 'Ingresos Operativos', defaultType: 'INCOME' },
      { key: 'extraCost', label: 'Costes extra de venta', side: 'credit', description: 'Se acredita el importe de la descripción variable cobrada al cliente', defaultCode: '4010', defaultName: 'Costes extra de venta', defaultType: 'INCOME' },
      { key: 'delivery', label: 'Delivery', side: 'credit', description: 'Se acredita el importe cobrado por delivery', defaultCode: '4020', defaultName: 'Ingresos por Delivery', defaultType: 'INCOME' },
      { key: 'ivaPayable', label: 'IVA por Pagar', side: 'credit', description: 'Se acredita el IVA', defaultCode: '2100', defaultName: 'IVA por Pagar', defaultType: 'LIABILITY' },
      { key: 'receivable', label: 'Cuenta por Cobrar', side: 'debit', description: 'Se debita cuando la factura queda a crédito', defaultCode: '1100', defaultName: 'Cuentas por Cobrar', defaultType: 'ASSET', anyType: true },
      { key: 'cogs', label: 'Costo de ventas', side: 'debit', description: 'Se debita el costo del inventario vendido (presentación de ingreso completo)', defaultCode: '5810', defaultName: 'Costo de Ventas', defaultType: 'EXPENSE', anyType: true },
    ],
  },
  {
    id: 'payment', label: 'Cobros', icon: Receipt,
    description: 'Cuando la factura queda pagada, se registra el cobro según su forma de pago y banco global',
    fields: [
      { key: 'cash', label: 'Efectivo / Caja', side: 'debit', description: 'Se debita el efectivo recibido', defaultCode: '1000', defaultName: 'Caja y Bancos', defaultType: 'ASSET' },
      { key: 'receivable', label: 'Cuenta por Cobrar', side: 'credit', description: 'Se acredita la cuenta por cobrar', defaultCode: '1100', defaultName: 'Cuentas por Cobrar', defaultType: 'ASSET' },
      { key: 'customerBalance', label: 'Saldo a favor del cliente', side: 'debit', description: 'Se debita al aplicar el saldo a favor del cliente en una factura o crédito', defaultCode: '1100', defaultName: 'Saldo a favor del cliente', defaultType: 'ASSET' },
      { key: 'withholdingReceivable', label: 'Retención DGI a favor (retenida por el cliente)', side: 'debit', description: 'Se debita la retención DGI (IR/IVA) que el cliente aplica al pagar la factura (crédito fiscal a favor, no es efectivo recibido)', defaultCode: '1140', defaultName: 'Retenciones DGI a Favor', defaultType: 'ASSET' },
      { key: 'imiWithholdingReceivable', label: 'Retención IMI a favor (retenida por el cliente)', side: 'debit', description: 'Se debita la retención IMI (alcaldía) que el cliente aplica al pagar la factura (crédito fiscal a favor, no es efectivo recibido)', defaultCode: '1150', defaultName: 'Retenciones IMI a Favor', defaultType: 'ASSET' },
    ],
  },
  {
    id: 'cashSale', label: 'Facturación por Caja', icon: Wallet,
    description: 'Venta POS pagada en el momento → medio de cobro + Ingresos netos + IVA + salida de inventario en un solo asiento',
    fields: [
      { key: 'cash', label: 'Efectivo / Caja', side: 'debit', description: 'Se debita la cuenta global de efectivo para Facturación por Caja', defaultCode: '1000', defaultName: 'Caja y Bancos', defaultType: 'ASSET' },
      { key: 'customerBalance', label: 'Saldo a favor del cliente', side: 'debit', description: 'Se debita al aplicar saldo a favor en una venta POS', defaultCode: '1100', defaultName: 'Saldo a favor del cliente', defaultType: 'ASSET' },
      { key: 'withholdingReceivable', label: 'Retención DGI a favor (retenida por el cliente)', side: 'debit', description: 'Se debita la retención DGI (IR/IVA) que el cliente aplica al pagar en caja (crédito fiscal a favor, no es efectivo recibido)', defaultCode: '1140', defaultName: 'Retenciones DGI a Favor', defaultType: 'ASSET' },
      { key: 'imiWithholdingReceivable', label: 'Retención IMI a favor (retenida por el cliente)', side: 'debit', description: 'Se debita la retención IMI (alcaldía) que el cliente aplica al pagar en caja (crédito fiscal a favor, no es efectivo recibido)', defaultCode: '1150', defaultName: 'Retenciones IMI a Favor', defaultType: 'ASSET' },
      { key: 'income', label: 'Ingresos por Ventas', side: 'credit', description: 'Se acredita el subtotal POS sin IVA menos el costo real del inventario vendido', defaultCode: '4000', defaultName: 'Ingresos por Ventas', defaultType: 'INCOME' },
      { key: 'extraCost', label: 'Costes extra de venta', side: 'credit', description: 'Se acredita el importe de la descripción variable cobrada en caja', defaultCode: '4010', defaultName: 'Costes extra de venta', defaultType: 'INCOME' },
      { key: 'delivery', label: 'Delivery', side: 'credit', description: 'Se acredita el importe cobrado por delivery en caja', defaultCode: '4020', defaultName: 'Ingresos por Delivery', defaultType: 'INCOME' },
      { key: 'ivaPayable', label: 'IVA por Pagar', side: 'credit', description: 'Se acredita el IVA de la venta POS', defaultCode: '2100', defaultName: 'IVA por Pagar', defaultType: 'LIABILITY' },
      { key: 'cogs', label: 'Costo de ventas', side: 'debit', description: 'Se debita el costo del inventario vendido (presentación de ingreso completo)', defaultCode: '5810', defaultName: 'Costo de Ventas', defaultType: 'EXPENSE', anyType: true },
    ],
  },
  {
    id: 'customerLoan', label: 'Préstamos a clientes', icon: Wallet,
    description: 'Desembolso de préstamos y abonos: CxC, efectivo para Caja e ingresos por intereses',
    fields: [
      { key: 'cash', label: 'Caja de desembolso', side: 'credit', description: 'Se acredita al desembolsar el principal desde una sesión de Caja. Los desembolsos desde Banco usan la cuenta bancaria seleccionada.', defaultCode: '1000', defaultName: 'Caja General', defaultType: 'ASSET' },
      { key: 'receivable', label: 'Préstamos por cobrar', side: 'both', description: 'Se debita al desembolsar y se acredita al recibir cada abono del préstamo.', defaultCode: '1100', defaultName: 'Cuentas por Cobrar', defaultType: 'ASSET' },
      { key: 'interestIncome', label: 'Ingresos por intereses de préstamos', side: 'credit', description: 'Se acredita por el interés fijo reconocido al emitir el préstamo.', defaultCode: '4200', defaultName: 'Ingresos por Intereses de Préstamos', defaultType: 'INCOME' },
    ],
  },
  {
    id: 'supplierLoan', label: 'Préstamos de proveedores', icon: Wallet,
    description: 'Al recibir el préstamo se reconoce el pasivo; el interés se registra como gasto al pagar cada cuota.',
    fields: [
      { key: 'liability', label: 'Préstamos por pagar a proveedores', side: 'both', description: 'Se acredita al recibir el préstamo y se debita por el capital pagado.', defaultCode: '', defaultName: 'Préstamos por pagar a proveedores', defaultType: 'LIABILITY' },
      { key: 'interestExpense', label: 'Gastos por intereses de préstamos', side: 'debit', description: 'Se debita al pagar el interés de cada cuota.', defaultCode: '', defaultName: 'Gastos por intereses de préstamos', defaultType: 'EXPENSE' },
    ],
  },
  {
     id: 'purchaseReceipt', label: 'Recepciones de compra', icon: Package,
    description: 'Al aprobar la recepción se reconoce la compra; el pago posterior solo cancela CxP. La cuenta de Inventario/Gasto se toma de la bodega destino',
    fields: [
      { key: 'ivaCreditable', label: 'IVA Acreditable', side: 'debit', description: 'Se utiliza para registrar pagos a proveedores: se debita el IVA soportado que la empresa puede acreditar', defaultCode: '1130', defaultName: 'IVA Acreditable', defaultType: 'ASSET' },
      { key: 'irWithholdingPayable', label: 'IR retenido por pagar', side: 'credit', description: 'Se utiliza para registrar pagos a proveedores: se acredita el IR retenido al proveedor', defaultCode: '2300', defaultName: 'IR Retenido por Pagar', defaultType: 'LIABILITY' },
      { key: 'ivaWithholdingPayable', label: 'IVA retenido por pagar', side: 'credit', description: 'Se utiliza para registrar pagos a proveedores: se acredita el IVA retenido al proveedor', defaultCode: '2110', defaultName: 'IVA Retenido por Pagar', defaultType: 'LIABILITY' },
      { key: 'otherWithholdingPayable', label: 'Otras retenciones por pagar', side: 'credit', description: 'Se utiliza para registrar pagos a proveedores: se acreditan otras retenciones fiscales', defaultCode: '2130', defaultName: 'Otras Retenciones por Pagar', defaultType: 'LIABILITY' },
      { key: 'payable', label: 'Cuenta por Pagar', side: 'credit', description: 'Se utiliza para registrar pagos a proveedores: se acredita la deuda con el proveedor', defaultCode: '2000', defaultName: 'Cuentas por Pagar', defaultType: 'LIABILITY' },
      { key: 'cash', label: 'Efectivo / Caja', side: 'credit', description: 'Se utiliza para registrar pagos a proveedores realizados desde caja', defaultCode: '1000', defaultName: 'Caja y Bancos', defaultType: 'ASSET' },
    ],
  },
  {
    id: 'expense', label: 'Gastos', icon: FileText,
    description: 'Solo al pagar el gasto → cuenta de gasto + medio de pago',
    fields: [
      { key: 'expense', label: 'Cuenta de Gasto', side: 'debit', description: 'Se debita el gasto', defaultCode: '5000', defaultName: 'Gastos Operativos', defaultType: 'EXPENSE' },
      { key: 'ivaCreditable', label: 'IVA Acreditable de Gastos', side: 'debit', description: 'Se debita por separado el IVA incluido en el monto total del gasto', defaultCode: '1130', defaultName: 'IVA Acreditable', defaultType: 'ASSET' },
      { key: 'cash', label: 'Caja / Bancos', side: 'credit', description: 'Se acredita la salida de efectivo', defaultCode: '1000', defaultName: 'Caja y Bancos', defaultType: 'ASSET' },
    ],
  },
  {
    id: 'supplierCredit', label: 'Créditos de proveedor aplicados', icon: RotateCcw,
    description: 'Crédito aplicado → disminuye CxP y revierte inventario o compras',
    fields: [
      { key: 'payable', label: 'Cuenta por Pagar', side: 'debit', description: 'Se debita la deuda que disminuye con el crédito', defaultCode: '2000', defaultName: 'Cuentas por Pagar', defaultType: 'LIABILITY' },
      { key: 'inventory', label: 'Inventario / Compras', side: 'credit', description: 'Se acredita la reversión del inventario o la compra', defaultCode: '1200', defaultName: 'Inventario y compras', defaultType: 'ASSET' },
      { key: 'ivaCreditable', label: 'IVA Acreditable', side: 'credit', description: 'Se revierte el IVA acreditado', defaultCode: '1130', defaultName: 'IVA Acreditable', defaultType: 'ASSET', anyType: true },
      { key: 'irWithholdingPayable', label: 'IR retenido por pagar', side: 'debit', description: 'Se revierte el IR retenido', defaultCode: '2300', defaultName: 'IR Retenido por Pagar', defaultType: 'LIABILITY', anyType: true },
      { key: 'ivaWithholdingPayable', label: 'IVA retenido por pagar', side: 'debit', description: 'Se revierte el IVA retenido', defaultCode: '2110', defaultName: 'IVA Retenido por Pagar', defaultType: 'LIABILITY', anyType: true },
      { key: 'otherWithholdingPayable', label: 'Otras retenciones por pagar', side: 'debit', description: 'Se revierten otras retenciones', defaultCode: '2130', defaultName: 'Otras Retenciones por Pagar', defaultType: 'LIABILITY', anyType: true },
    ],
  },
  {
    id: 'openingBalance', label: 'Saldos de apertura', icon: BookOpen,
    description: 'Contrapartida patrimonial para reconocer las cuentas por cobrar y por pagar heredadas',
    fields: [
      { key: 'equity', label: 'Patrimonio de apertura', side: 'credit', description: 'Contrapartida de los saldos pendientes de clientes y proveedores. Debe ser una cuenta patrimonial de detalle.', defaultCode: '', defaultName: 'Patrimonio de apertura', defaultType: 'EQUITY' },
    ],
  },
  {
    id: 'payroll', label: 'Nóminas', icon: Users,
    description: 'Un solo asiento al pagar la nómina: costos laborales, obligaciones y salida del neto',
    fields: [
      { key: 'salaryExpense', label: 'Salario base', side: 'debit', description: 'Se debita el salario base devengado', defaultCode: '5100', defaultName: 'Salarios base', defaultType: 'EXPENSE' },
      { key: 'bonusesExpense', label: 'Bonificaciones', side: 'debit', description: 'Se debitan las bonificaciones devengadas', defaultCode: '5110', defaultName: 'Bonificaciones', defaultType: 'EXPENSE' },
      { key: 'overtimeExpense', label: 'Horas extras', side: 'debit', description: 'Se debita el pago por horas extras', defaultCode: '5120', defaultName: 'Horas extras', defaultType: 'EXPENSE' },
      { key: 'commissionsExpense', label: 'Comisiones', side: 'debit', description: 'Se debita la comisión incluida en nómina', defaultCode: '5130', defaultName: 'Comisiones', defaultType: 'EXPENSE' },
      { key: 'inssPatronalExpense', label: 'Gasto INSS patronal', side: 'debit', description: 'Se debita el aporte patronal asumido por la empresa', defaultCode: '5140', defaultName: 'Aporte patronal INSS', defaultType: 'EXPENSE' },
      { key: 'inatecExpense', label: 'Gasto INATEC', side: 'debit', description: 'Se debita el aporte patronal de INATEC', defaultCode: '5150', defaultName: 'Aporte patronal INATEC', defaultType: 'EXPENSE' },
      { key: 'thirteenthExpense', label: 'Provisión de aguinaldo', side: 'debit', description: 'Se debita la provisión del décimo tercer mes', defaultCode: '5160', defaultName: 'Provisión de aguinaldo', defaultType: 'EXPENSE' },
      { key: 'vacationExpense', label: 'Provisión de vacaciones', side: 'debit', description: 'Se debita la provisión de vacaciones', defaultCode: '5170', defaultName: 'Provisión de vacaciones', defaultType: 'EXPENSE' },
      { key: 'indemnityExpense', label: 'Provisión de indemnización', side: 'debit', description: 'Se debita la provisión de indemnización', defaultCode: '5180', defaultName: 'Provisión de indemnización', defaultType: 'EXPENSE' },
      { key: 'inssLaboralPayable', label: 'INSS laboral por pagar', side: 'credit', description: 'Retención INSS al empleado', defaultCode: '2200', defaultName: 'INSS laboral por pagar', defaultType: 'LIABILITY' },
      { key: 'inssPatronalPayable', label: 'INSS patronal por pagar', side: 'credit', description: 'Obligación patronal de INSS', defaultCode: '2210', defaultName: 'INSS patronal por pagar', defaultType: 'LIABILITY' },
      { key: 'inatecPayable', label: 'INATEC por pagar', side: 'credit', description: 'Obligación patronal de INATEC', defaultCode: '2220', defaultName: 'INATEC por pagar', defaultType: 'LIABILITY' },
      { key: 'irPayable', label: 'IR por pagar', side: 'credit', description: 'Retención de IR al empleado', defaultCode: '2300', defaultName: 'IR por Pagar', defaultType: 'LIABILITY' },
      { key: 'otherDeductionsPayable', label: 'Otras deducciones', side: 'credit', description: 'Deducciones adicionales retenidas al empleado', defaultCode: '2400', defaultName: 'Otras deducciones por pagar', defaultType: 'LIABILITY' },
      { key: 'thirteenthPayable', label: 'Aguinaldo por pagar', side: 'credit', description: 'Pasivo acumulado por aguinaldo', defaultCode: '2410', defaultName: 'Aguinaldo por pagar', defaultType: 'LIABILITY' },
      { key: 'vacationPayable', label: 'Vacaciones por pagar', side: 'credit', description: 'Pasivo acumulado por vacaciones', defaultCode: '2420', defaultName: 'Vacaciones por pagar', defaultType: 'LIABILITY' },
      { key: 'indemnityPayable', label: 'Indemnización por pagar', side: 'credit', description: 'Pasivo acumulado por indemnización', defaultCode: '2430', defaultName: 'Indemnización por pagar', defaultType: 'LIABILITY' },
      { key: 'cash', label: 'Caja / Bancos', side: 'credit', description: 'Se acredita al pagar el neto al empleado', defaultCode: '1000', defaultName: 'Caja y Bancos', defaultType: 'ASSET' },
    ],
  },
  {
    id: 'inventoryAdjustment', label: 'Ajustes de Inventario', icon: BarChart3,
    description: 'Ajuste físico de sucursal → cuenta detalle de la bodega y resultado por motivo',
    fields: [
      { key: 'surplus', label: 'Sobrantes', side: 'credit', description: 'Resultado por aumento físico de existencias', defaultCode: '4020', defaultName: 'Sobrantes de Inventario', defaultType: 'INCOME' },
      { key: 'shrinkage', label: 'Mermas', side: 'debit', description: 'Resultado por merma de inventario', defaultCode: '5310', defaultName: 'Merma de Inventario', defaultType: 'EXPENSE' },
      { key: 'shortage', label: 'Faltantes', side: 'debit', description: 'Resultado por faltante de inventario', defaultCode: '5320', defaultName: 'Faltantes de Inventario', defaultType: 'EXPENSE' },
      { key: 'loss', label: 'Pérdidas', side: 'debit', description: 'Resultado por pérdida de inventario', defaultCode: '5300', defaultName: 'Pérdida de Inventario', defaultType: 'EXPENSE' },
      { key: 'deterioration', label: 'Deterioro', side: 'debit', description: 'Resultado por deterioro de inventario', defaultCode: '5330', defaultName: 'Deterioro de Inventario', defaultType: 'EXPENSE' },
    ],
  },
  {
    id: 'inventoryShortfall', label: 'Faltantes de entrega', icon: BarChart3,
    description: 'Faltante ligado a producto, factura, cliente y conductor → según el tratamiento: cobro al conductor, descuento sobre ventas o consumo. Sin cuentas por defecto: elige las de tu empresa.',
    fields: [
      { key: 'driverReceivable', label: 'Cuentas por cobrar empleados', side: 'debit', description: 'Se debita cuando el faltante lo paga el conductor', defaultCode: '', defaultName: 'Cuentas por cobrar empleados', defaultType: 'ASSET', anyType: true },
      { key: 'salesDiscount', label: 'Descuentos sobre ventas', side: 'debit', description: 'Se debita cuando la empresa asume el faltante y se acredita al cliente', defaultCode: '', defaultName: 'Descuentos sobre ventas', defaultType: 'INCOME', anyType: true },
      { key: 'inventoryLoss', label: 'Pérdidas de inventario', side: 'debit', description: 'Se debita cuando el faltante se trata como consumo', defaultCode: '', defaultName: 'Pérdidas de inventario', defaultType: 'EXPENSE', anyType: true },
      { key: 'customerReceivable', label: 'Cuentas por cobrar clientes', side: 'credit', description: 'Se acredita al dar crédito al cliente por el faltante (cobro al conductor o descuento)', defaultCode: '', defaultName: 'Cuentas por cobrar clientes', defaultType: 'ASSET', anyType: true },
      { key: 'consumptionOffset', label: 'Contrapartida de consumo', side: 'credit', description: 'Se acredita en el tratamiento de consumo (inventario o costo de ventas)', defaultCode: '', defaultName: 'Contrapartida de consumo', defaultType: 'ASSET', anyType: true },
    ],
  },
  {
    id: 'creditNote', label: 'Créditos', icon: RotateCcw,
    description: 'Venta a crédito directa → reconoce CxC, IVA e ingresos netos y descuenta el inventario',
    fields: [
      { key: 'income', label: 'Ingresos por Ventas', side: 'credit', description: 'Se acredita al reconocer la venta a crédito', defaultCode: '4000', defaultName: 'Ingresos por Ventas', defaultType: 'INCOME' },
      { key: 'extraCost', label: 'Costos adicionales cobrados', side: 'credit', description: 'Se acredita si el crédito incluye cargos adicionales', defaultCode: '4010', defaultName: 'Costes extra de venta', defaultType: 'INCOME' },
      { key: 'delivery', label: 'Ingresos por Delivery', side: 'credit', description: 'Se acredita si el crédito incluye delivery', defaultCode: '4020', defaultName: 'Ingresos por Delivery', defaultType: 'INCOME' },
      { key: 'ivaPayable', label: 'IVA por Pagar', side: 'credit', description: 'Se acredita el IVA generado por la venta', defaultCode: '2100', defaultName: 'IVA por Pagar', defaultType: 'LIABILITY' },
      { key: 'receivable', label: 'Cuenta por Cobrar', side: 'debit', description: 'Se debita para aumentar el saldo pendiente del cliente', defaultCode: '1100', defaultName: 'Cuentas por Cobrar', defaultType: 'ASSET' },
      { key: 'cogs', label: 'Costo de ventas', side: 'debit', description: 'Se debita el costo del inventario vendido (presentación de ingreso completo)', defaultCode: '5810', defaultName: 'Costo de Ventas', defaultType: 'EXPENSE', anyType: true },
    ],
  },
  {
    id: 'saleReturn', label: 'Notas de Crédito', icon: Undo2,
    description: 'Retorno de mercancía → un solo asiento ajusta CxC, IVA, devolución e inventario',
    fields: [
      { key: 'returns', label: 'Devoluciones', side: 'debit', description: 'Se debita devoluciones', defaultCode: '4100', defaultName: 'Devoluciones y Descuentos', defaultType: 'INCOME' },
      { key: 'receivable', label: 'Cuenta por Cobrar', side: 'credit', description: 'Se acredita CxC', defaultCode: '1100', defaultName: 'Cuentas por Cobrar', defaultType: 'ASSET' },
      { key: 'ivaPayable', label: 'IVA por Pagar', side: 'debit', description: 'Se debita el IVA que se revierte', defaultCode: '2100', defaultName: 'IVA por Pagar', defaultType: 'LIABILITY', anyType: true },
      { key: 'cogs', label: 'Costo de ventas', side: 'credit', description: 'Se revierte el costo del inventario devuelto (presentación de ingreso completo)', defaultCode: '5810', defaultName: 'Costo de Ventas', defaultType: 'EXPENSE', anyType: true },
      { key: 'loss', label: 'Pérdida por devolución', side: 'debit', description: 'Costo de los productos devueltos que se desechan', defaultCode: '5300', defaultName: 'Pérdida por devolución', defaultType: 'EXPENSE', anyType: true },
    ],
  },
  {
    id: 'debitNote', label: 'Notas de Débito', icon: FileText,
    description: 'Cargo al cliente → CxC, caja o banco contra la cuenta del cargo. Los campos sin cuenta usan las de Ventas y Cobros (el cargo, la de Gastos Bancarios).',
    fields: [
      { key: 'receivable', label: 'Cuenta por Cobrar', side: 'both', description: 'Se debita cuando la nota queda en cartera y se acredita al cobrarla', defaultCode: '1100', defaultName: 'Cuentas por Cobrar', defaultType: 'ASSET' },
      { key: 'cash', label: 'Efectivo / Caja', side: 'debit', description: 'Se debita cuando la nota se cobra en efectivo. Por transferencia se usa la cuenta del banco.', defaultCode: '1000', defaultName: 'Caja y Bancos', defaultType: 'ASSET' },
      { key: 'income', label: 'Cargo de la nota', side: 'credit', description: 'Contrapartida del cargo (comisiones u otros cobros al cliente)', defaultCode: '', defaultName: 'Cargos a clientes', defaultType: 'INCOME', anyType: true },
    ],
  },
  {
    id: 'hrTraining', label: 'Formación y Capacitaciones', icon: Users,
    description: 'Gasto pagado de formación → gasto + efectivo o banco global',
    fields: [
      { key: 'expense', label: 'Gasto de Formación', side: 'debit', description: 'Se debita el costo pagado de la capacitación', defaultCode: '5600', defaultName: 'Formación y capacitación', defaultType: 'EXPENSE' },
      { key: 'cash', label: 'Efectivo / Caja', side: 'credit', description: 'Se acredita el efectivo pagado en Formación', defaultCode: '1000', defaultName: 'Caja y Bancos', defaultType: 'ASSET' },
      { key: 'ivaCreditable', label: 'IVA Acreditable', side: 'debit', description: 'Se debita el IVA del gasto que la empresa puede acreditar', defaultCode: '1130', defaultName: 'IVA Acreditable', defaultType: 'ASSET', anyType: true },
    ],
  },
  {
    id: 'hrBenefit', label: 'Beneficios de Empleados', icon: Users,
    description: 'Gasto pagado de beneficios → gasto + efectivo o banco global',
    fields: [
      { key: 'expense', label: 'Gasto de Beneficios', side: 'debit', description: 'Se debita el costo pagado de los beneficios', defaultCode: '5700', defaultName: 'Beneficios de empleados', defaultType: 'EXPENSE' },
      { key: 'cash', label: 'Efectivo / Caja', side: 'credit', description: 'Se acredita el efectivo pagado en Beneficios', defaultCode: '1000', defaultName: 'Caja y Bancos', defaultType: 'ASSET' },
      { key: 'ivaCreditable', label: 'IVA Acreditable', side: 'debit', description: 'Se debita el IVA del gasto que la empresa puede acreditar', defaultCode: '1130', defaultName: 'IVA Acreditable', defaultType: 'ASSET', anyType: true },
    ],
  },
  {
    id: 'financialIncome', label: 'Ingresos de Finanzas', icon: DollarSign,
    description: 'Ingresos manuales y recurrentes → cuenta de ingreso configurada',
    fields: [
      { key: 'income', label: 'Cuenta de Ingresos', side: 'credit', description: 'Cuenta contable donde se clasifica el ingreso', defaultCode: '4000', defaultName: 'Ingresos Financieros', defaultType: 'INCOME' },
    ],
  },
  {
    id: 'hrExpense', label: 'Gastos de Recursos Humanos', icon: Users,
    description: 'Gasto auxiliar genérico de RR. HH. cuando el proceso no tiene subvista propia',
    fields: [
      { key: 'expense', label: 'Cuenta de Gasto RR.HH.', side: 'debit', description: 'Se debita el gasto de personal no asociado a nómina ni subvista', defaultCode: '5700', defaultName: 'Gastos de Recursos Humanos', defaultType: 'EXPENSE' },
      { key: 'ivaCreditable', label: 'IVA Acreditable', side: 'debit', description: 'Se debita el IVA del gasto que la empresa puede acreditar', defaultCode: '1130', defaultName: 'IVA Acreditable', defaultType: 'ASSET', anyType: true },
    ],
  },
  {
    id: 'financialExpense', label: 'Gastos de Finanzas', icon: Wallet,
    description: 'Gastos manuales y recurrentes → cuenta de gasto configurada',
    fields: [
      { key: 'expense', label: 'Cuenta de Gastos', side: 'debit', description: 'Cuenta contable donde se clasifica el gasto', defaultCode: '5000', defaultName: 'Gastos Financieros', defaultType: 'EXPENSE' },
      { key: 'ivaCreditable', label: 'IVA Acreditable de Gastos', side: 'debit', description: 'Se debita por separado el IVA incluido en el monto total del gasto', defaultCode: '1130', defaultName: 'IVA Acreditable', defaultType: 'ASSET' },
    ],
  },
  {
    id: 'cashRegister', label: 'Cierre de Caja', icon: Wallet,
    description: 'Apertura y cierre son control operativo; solo las diferencias del arqueo generan asiento',
    fields: [
      { key: 'cash', label: 'Caja global', side: 'debit', description: 'Cuenta única del efectivo físico de todas las cajas', defaultCode: '1000', defaultName: 'Caja', defaultType: 'ASSET' },
      { key: 'shortage', label: 'Faltantes de Caja', side: 'debit', description: 'Se debita cuando el efectivo contado es menor al esperado', defaultCode: '5310', defaultName: 'Faltantes de Caja', defaultType: 'EXPENSE' },
      { key: 'surplus', label: 'Sobrantes de Caja', side: 'credit', description: 'Se acredita cuando el efectivo contado supera al esperado', defaultCode: '4020', defaultName: 'Sobrantes de Caja', defaultType: 'INCOME' },
    ],
  },
  {
    id: 'currencyRevaluation', label: 'Diferencias Cambiarias', icon: ArrowLeftRight,
    description: 'Revaluación de saldos abiertos en moneda extranjera al cierre',
    fields: [
      { key: 'unrealizedGain', label: 'Ganancia cambiaria no realizada', side: 'credit', description: 'Se acredita cuando la revaluación incrementa el valor económico', defaultCode: '4200', defaultName: 'Ganancia Cambiaria No Realizada', defaultType: 'INCOME' },
      { key: 'unrealizedLoss', label: 'Pérdida cambiaria no realizada', side: 'debit', description: 'Se debita cuando la revaluación reduce el valor económico', defaultCode: '5400', defaultName: 'Pérdida Cambiaria No Realizada', defaultType: 'EXPENSE' },
      { key: 'realizedGain', label: 'Ganancia cambiaria realizada', side: 'credit', description: 'Diferencia cambiaria al aplicar un abono a un saldo histórico en moneda extranjera', defaultCode: '4200', defaultName: 'Ganancia Cambiaria', defaultType: 'INCOME' },
      { key: 'realizedLoss', label: 'Pérdida cambiaria realizada', side: 'debit', description: 'Diferencia cambiaria al aplicar un abono a un saldo histórico en moneda extranjera', defaultCode: '5400', defaultName: 'Pérdida Cambiaria', defaultType: 'EXPENSE' },
    ],
  },
  {
    id: 'inventory', label: 'Inventario de Mercancías', icon: Package,
    description: 'Cuenta control de inventario para organizar las cuentas operativas de las bodegas',
    fields: [
      { key: 'control', label: 'Cuenta Control de Inventario', side: 'debit', description: 'Se debita al recibir mercancía y se acredita al salir; nunca se postea directamente (solo consolida)', defaultCode: '1200', defaultName: 'Inventario', defaultType: 'ASSET' },
      { key: 'serviceCostDebit', label: 'Costo de Servicios (Debe)', side: 'debit', description: 'Se debita al reconocer el costo de cada servicio vendido, incluso en ventas mixtas o cobros parciales', defaultCode: '5800', defaultName: 'Costos directos de operación', defaultType: 'EXPENSE' },
      { key: 'serviceCostCredit', label: 'Contrapartida de Servicios (Haber)', side: 'credit', description: 'Se acredita como contrapartida del costo del servicio; no representa stock ni una bodega', defaultCode: '1250', defaultName: 'Contrapartida de costos de servicios', defaultType: 'ASSET' },
      { key: 'inTransit', label: 'Inventario en tránsito', side: 'debit', description: 'Cuenta puente de los traslados entre sucursal y almacén corporativo', defaultCode: '1205', defaultName: 'Inventario en tránsito', defaultType: 'ASSET', anyType: true },
    ],
  },
  {
    id: 'projects', label: 'Costos de Proyectos', icon: Building2,
    description: 'Costos de proyectos ejecutados → gasto del proyecto + cuenta por pagar configurada',
    fields: [
      { key: 'expense', label: 'Gasto del Proyecto', side: 'debit', description: 'Se debita el costo ejecutado del proyecto', defaultCode: '5100', defaultName: 'Gastos de Proyectos', defaultType: 'EXPENSE' },
      { key: 'payable', label: 'Cuenta por Pagar', side: 'credit', description: 'Se acredita la obligación asociada al costo del proyecto', defaultCode: '2000', defaultName: 'Cuentas por Pagar', defaultType: 'LIABILITY' },
    ],
  },
  {
    id: 'fixedAsset', label: 'Activos Fijos', icon: Building2,
    description: 'Registro de activos y depreciación del período: DEBE gasto de depreciación / HABER depreciación acumulada',
    fields: [
      { key: 'asset', label: 'Activos Fijos', side: 'debit', description: 'Se debita al registrar la adquisición de un activo', defaultCode: '1300', defaultName: 'Activos Fijos', defaultType: 'ASSET' },
      { key: 'depreciationExpense', label: 'Gasto de Depreciación', side: 'debit', description: 'Se debita la depreciación del período', defaultCode: '5320', defaultName: 'Depreciación', defaultType: 'EXPENSE' },
      { key: 'accumulatedDepreciation', label: 'Depreciación Acumulada', side: 'credit', description: 'Se acredita la depreciación acumulada (contracuenta de activo)', defaultCode: '1280', defaultName: 'Depreciación Acumulada', defaultType: 'ASSET' },
    ],
  },
  {
    id: 'bankReconciliation', label: 'Conciliación Bancaria', icon: Landmark,
    description: 'Ajustes detectados al conciliar el estado de cuenta: comisiones del banco e intereses a favor',
    fields: [
      { key: 'bankFees', label: 'Gastos Bancarios', side: 'debit', description: 'Comisiones y cargos del banco que no estaban en el libro', defaultCode: '5350', defaultName: 'Gastos Bancarios', defaultType: 'EXPENSE' },
      { key: 'interestIncome', label: 'Ingresos por Intereses', side: 'credit', description: 'Intereses a favor registrados en el estado de cuenta', defaultCode: '4040', defaultName: 'Ingresos por Intereses', defaultType: 'INCOME' },
    ],
  },
]

/** Procesos cuyo asiento no pasa por el motor automático: no pueden quedar pendientes. */
const NO_PENDING_MODULE_IDS = new Set(['projects', 'bankReconciliation', 'inventory'])

/** Cuentas que solo se piden con el switch «Notas de crédito por tipo» de Ventas. Sin valores por defecto. */
const CREDIT_NOTE_DETAIL_FIELDS = [
  { key: 'discountExpense', label: 'Descuentos de precio y pronto pago', side: 'debit' as const, description: 'Gasto de venta que se debita con una nota de descuento', defaultCode: '', defaultName: 'Descuentos sobre ventas', defaultType: 'EXPENSE' as const, anyType: true },
  { key: 'couponExpense', label: 'Gasto por cupones', side: 'debit' as const, description: 'Se debita al aplicar un cupón concedido al cliente', defaultCode: '', defaultName: 'Gasto por cupones', defaultType: 'EXPENSE' as const, anyType: true },
  { key: 'couponLiability', label: 'Cupones por aplicar (pasivo)', side: 'credit' as const, description: 'Pasivo del cupón; se descarga cuando el cliente lo usa', defaultCode: '', defaultName: 'Cupones por aplicar', defaultType: 'LIABILITY' as const },
  { key: 'priceIncreaseIncome', label: 'Aumento de precio (nota de débito)', side: 'credit' as const, description: 'Contrapartida de la nota de débito cuando el precio sube', defaultCode: '', defaultName: 'Ajuste de precio', defaultType: 'INCOME' as const, anyType: true },
]

/** Nota por pérdida que asume la empresa. Vacía, usa «Pérdida por devolución». */
const DELIVERY_LOSS_FIELD = { key: 'deliveryLossExpense', label: 'Pérdida en entregas asumida por la empresa', side: 'debit' as const, description: 'Se debita con una nota por pérdida que no se cobra al conductor; vacía usa «Pérdida por devolución»', defaultCode: '', defaultName: 'Pérdida en entregas', defaultType: 'EXPENSE' as const, anyType: true }

const SALES_MODULE_IDS = new Set(['invoice', 'payment', 'cashSale', 'customerLoan', 'saleReturn', 'creditNote', 'debitNote', 'cashRegister'])

const OPERATIONAL_ONLY_MODULE_IDS = new Set(['paymentMade'])

const ACCOUNTING_MODULE_REQUIRED_FAMILIES: Record<string, string[]> = {
  invoice: ['SALES'],
  payment: ['SALES'],
  cashSale: ['SALES'],
  customerLoan: ['SALES'],
  saleReturn: ['SALES'],
  creditNote: ['SALES'],
  debitNote: ['SALES'],
  cashRegister: ['SALES'],
  purchaseReceipt: ['PURCHASES'],
  expense: ['PURCHASES'],
  supplierCredit: ['PURCHASES'],
  payroll: ['HR'],
  hrTraining: ['HR'],
  hrBenefit: ['HR'],
  hrExpense: ['HR'],
  financialIncome: ['FINANCIAL'],
  supplierLoan: ['PURCHASES'],
  financialExpense: ['FINANCIAL'],
  currencyRevaluation: ['FINANCIAL'],
  fixedAsset: ['FINANCIAL'],
  bankReconciliation: ['FINANCIAL'],
  inventoryAdjustment: ['INVENTORY'],
  inventoryShortfall: ['INVENTORY'],
  inventory: ['INVENTORY'],
  projects: ['PROJECTS', 'PROYECTOS'],
  openingBalance: ['ACCOUNTING'],
}

const isMappedModuleEnabled = (moduleId: string, enabledModules: readonly string[]) => {
  const requiredFamilies = ACCOUNTING_MODULE_REQUIRED_FAMILIES[moduleId]
  if (!requiredFamilies) return true

  return requiredFamilies.some(family => enabledModules.some(enabledModule =>
    isEnterpriseModuleInFamily(enabledModule, family),
  ))
}

const ACCOUNTING_MODULE_GROUPS = [
  {
    id: 'purchases',
    label: 'Cuentas contables de Compras',
    description: 'Procesos de Compras que generan asiento: gastos, recepciones, pagos a proveedores, créditos aplicados y préstamos recibidos.',
    icon: Package,
    moduleIds: ['purchaseReceipt', 'expense', 'supplierCredit', 'supplierLoan'],
  },
  {
    id: 'hr',
    label: 'Cuentas contables de Recursos Humanos',
    description: 'Nómina, obligaciones laborales, formación y gastos de RR. HH.',
    icon: Users,
    moduleIds: ['payroll', 'hrTraining', 'hrBenefit', 'hrExpense'],
  },
  {
    id: 'finance',
    label: 'Cuentas contables de Finanzas',
    description: 'Clasificación contable de ingresos y gastos financieros.',
    icon: DollarSign,
    moduleIds: ['financialIncome', 'financialExpense'],
  },
  {
    id: 'banking',
    label: 'Cuentas de Activos Fijos y Bancos',
    description: 'Adquisición y depreciación de activos fijos, y ajustes de la conciliación bancaria.',
    icon: Landmark,
    moduleIds: ['fixedAsset', 'bankReconciliation'],
  },
  {
    id: 'operations',
    label: 'Cuentas contables de Inventario y operaciones',
    description: 'Inventario, costos de proyectos, ajustes, cierre de caja y diferencias cambiarias.',
    icon: Link2,
    moduleIds: ['projects', 'inventory', 'inventoryAdjustment', 'inventoryShortfall', 'cashRegister', 'currencyRevaluation', 'openingBalance'],
  },
  {
    id: 'other',
    label: 'Otras conexiones contables',
    description: 'Conexiones personalizadas definidas para procesos particulares.',
    icon: Network,
    moduleIds: [],
  },
]

const getMappingCodes = (value: unknown): string[] => {
  const candidates = Array.isArray(value) ? value : [value]
  return [...new Set(candidates.map(code => String(code ?? '').trim()).filter(Boolean))]
}

const getPrimaryMappingCode = (value: unknown) => getMappingCodes(value)[0] || ''

const getDefaultAccountMappings = () => Object.fromEntries(
  BUILTIN_MODULES
    .filter(module => !OPERATIONAL_ONLY_MODULE_IDS.has(module.id))
    .map(module => [module.id, Object.fromEntries(module.fields.map(field => [field.key, []]))]),
)

const ACCOUNT_TYPE_LABELS: Record<string, string> = {
  ASSET: 'Activo',
  LIABILITY: 'Pasivo',
  EQUITY: 'Patrimonio',
  INCOME: 'Ingreso',
  EXPENSE: 'Gasto',
}

const accountTypeLabel = (type?: string) => ACCOUNT_TYPE_LABELS[String(type || '').toUpperCase()] || 'Tipo no definido'

type AccountOptionState = {
  disabled: boolean
  label: string
  className: string
}

type AccountOption = AccountInfo & {
  disabled: boolean
  optionState: AccountOptionState
}

const GROUP_ACCOUNT_SUBTYPES = new Set(['MAIN_GROUP', 'GROUP'])

function isGroupingAccount(account: Pick<AccountInfo, 'isLeaf' | 'subtype'>) {
  return account.isLeaf === false || GROUP_ACCOUNT_SUBTYPES.has(String(account.subtype || '').toUpperCase())
}

function isBankParentMapping(moduleId: string | undefined, fieldKey: string) {
  return (fieldKey === 'card' || fieldKey === 'transfer')
    && (moduleId === 'payment' || moduleId === 'cashSale')
}

// Interruptor del usuario: permite elegir cuentas de cualquier tipo (p. ej. de resultados donde se espera balance).
// Nunca habilita cuentas inactivas ni agrupadoras: el asiento no puede publicarse en ellas.
const ANY_TYPE_STORAGE_KEY = 'accounting-config-any-account-type-v2'
// Por defecto se permite elegir cuentas de cualquier tipo; quien prefiera la guía estricta apaga el interruptor.
let allowAnyAccountType = typeof window === 'undefined' || window.localStorage?.getItem(ANY_TYPE_STORAGE_KEY) !== '0'

const anyTypeListeners = new Set<() => void>()
function setAllowAnyAccountType(next: boolean) {
  allowAnyAccountType = next
  try { window.localStorage.setItem(ANY_TYPE_STORAGE_KEY, next ? '1' : '0') } catch { /* sin almacenamiento */ }
  anyTypeListeners.forEach(listener => listener())
}
function useAllowAnyAccountType() {
  return useSyncExternalStore(
    listener => { anyTypeListeners.add(listener); return () => { anyTypeListeners.delete(listener) } },
    () => allowAnyAccountType,
  )
}

function getAccountOptionStateForType(
  account: AccountInfo,
  expectedType: ModuleField['defaultType'],
  allowBankParent = false,
  anyType = allowAnyAccountType,
): AccountOptionState {
  if (account.isActive === false) return { disabled: true, label: 'Inactiva · actívala en Plan de cuentas para poder usarla', className: 'text-red-500' }
  const typeMismatch = String(account.type).toUpperCase() !== expectedType
  if (typeMismatch && !anyType) {
    return { disabled: true, label: `Activa · Es ${accountTypeLabel(account.type)}`, className: 'text-amber-500' }
  }
  const grouping = isGroupingAccount(account)
  if (account.acceptsPostings === false && !(allowBankParent && grouping)) {
    return { disabled: true, label: 'No se puede usar: no acepta movimientos. Actívalo en Plan de cuentas o elige una subcuenta', className: 'text-red-500' }
  }
  if (grouping) {
    if (allowBankParent) {
      return { disabled: false, label: 'Activa · Cuenta mayor; recibe el subtotal de sus bancos hijos', className: 'text-amber-500' }
    }
    return { disabled: true, label: 'No se puede usar: es agrupadora. Elige una de sus subcuentas', className: 'text-red-500' }
  }
  if (typeMismatch) return { disabled: false, label: `Activa · Es ${accountTypeLabel(account.type)} (tipo distinto al habitual)`, className: 'text-amber-500' }
  return { disabled: false, label: 'Activa · Disponible', className: 'text-emerald-600' }
}

function getAccountOptionState(account: AccountInfo, field: ModuleField, moduleId?: string, anyType = allowAnyAccountType) {
  const state = getAccountOptionStateForType(account, field.defaultType, isBankParentMapping(moduleId, field.key), anyType || Boolean(field.anyType))
  if (!state.disabled && field.key === 'ivaPayable' && !isSalesVatPayableAccount(account)) {
    return { disabled: true, label: 'No corresponde a IVA por pagar', className: 'text-red-500' }
  }
  return state
}

const normalizeText = (value: string) => String(value || '')
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, ' ')
  .trim()

function isSalesVatPayableAccount(account: Pick<AccountInfo, 'name'>) {
  const name = normalizeText(account.name)
  const tokens = new Set(name.split(/\s+/).filter(Boolean))
  const identifiesVat = tokens.has('iva') || name.includes('valor agregado')
  const isWithholding = name.includes('retencion')
    || name.includes('retenido')
    || name.includes('renta')
    || tokens.has('ir')
  return identifiesVat && !isWithholding
}

const SUBTYPE_LABELS: Record<string, string> = {
  MAIN_GROUP: 'Grupo principal',
  GROUP: 'Grupo',
  DETAIL_ACCOUNT: 'Detalle',
  SUBACCOUNT: 'Subcuenta',
}

const subtypeLabel = (value?: string) => SUBTYPE_LABELS[String(value || '').toUpperCase()] || String(value || '') || '—'

function ModuleStatusBadge({ status }: { status: { total: number; defined: number; pct: number; complete: boolean } }) {
  const missing = Math.max(0, status.total - status.defined)

  return (
    <div className="inline-flex shrink-0 items-center gap-1.5">
      <span className={cn(
        'shrink-0 rounded-full px-2 py-0.5 text-[9px] font-black uppercase tracking-wider',
        status.complete ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400' : status.defined > 0 ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300' : 'bg-muted text-muted-foreground',
      )}>
        {status.total === 0 ? 'Sin campos' : status.complete ? <><Check className="mr-0.5 inline size-2.5" /> Listo</> : `Faltan ${missing}`}
      </span>
      {status.total > 0 && (
        <span className="whitespace-nowrap text-[10px] font-semibold text-muted-foreground">
          {formatQuantityNumber(status.defined)}/{formatQuantityNumber(status.total)} configuradas
        </span>
      )}
    </div>
  )
}

function AccountCodeInput({ code, field, moduleId, account, accountOptions, suggestions, configuredValid, configuredReason, ariaLabel, onChange }: {
  code: string
  field: ModuleField
  moduleId?: string
  account?: AccountInfo
  accountOptions: AccountOption[]
  suggestions: AccountSuggestion[]
  configuredValid?: boolean | null
  configuredReason?: string | null
  ariaLabel: string
  onChange: (val: string) => void
}) {
  const anyAccountType = useAllowAnyAccountType()
  const accountState = account ? getAccountOptionState(account, field, moduleId) : null
  const accountUnavailable = Boolean(accountState?.disabled)
  const accountTypeMismatch = Boolean(account && !field.anyType && String(account.type).toUpperCase() !== field.defaultType)
  const accountIsGroup = account ? isGroupingAccount(account) : false
  const effectiveAccountOptions = useMemo(() => accountOptions.map(accountOption => {
    const optionState = getAccountOptionState(accountOption, field, moduleId, anyAccountType)
    return { ...accountOption, disabled: optionState.disabled, optionState }
  }), [accountOptions, field, moduleId, anyAccountType])
  const recommended = useMemo(() => suggestions.flatMap(suggestion => {
    const option = effectiveAccountOptions.find(item => item.code === suggestion.code && !item.disabled)
    return option ? [{ option, suggestion }] : []
  }), [effectiveAccountOptions, suggestions])
  const recommendedCodes = useMemo(() => new Set(recommended.map(entry => entry.option.code)), [recommended])
  const topRecommendation = recommended[0]?.option
  const [subtypeFilter, setSubtypeFilter] = useState('ALL')
  const availableSubtypes = useMemo(() => {
    const seen = new Set<string>()
    for (const option of effectiveAccountOptions) {
      if (option.disabled) continue
      seen.add(String(option.subtype || '').toUpperCase())
    }
    return Array.from(seen).sort()
  }, [effectiveAccountOptions])
  const accountSelectOptions = useMemo(() => {
    const options = effectiveAccountOptions.map(accountOption => {
      const recommendation = recommended.find(entry => entry.option.code === accountOption.code)
      const subtype = subtypeLabel(accountOption.subtype)
      const baseDescription = `${accountTypeLabel(accountOption.type)} · ${subtype} · ${accountOption.optionState.label}`
      return {
        value: accountOption.code,
        label: `${accountOption.code} · ${accountOption.name}`,
        description: recommendation
          ? `★ Recomendada · ${recommendation.suggestion.reason} · puntaje ${recommendation.suggestion.score} · ${accountTypeLabel(accountOption.type)} · ${subtype}`
          : baseDescription,
        disabled: accountOption.disabled,
        subtype: String(accountOption.subtype || '').toUpperCase(),
      }
    })

    const order = (optionA: (typeof options)[number], optionB: (typeof options)[number]) => {
      const ra = recommendedCodes.has(optionA.value) ? 0 : 1
      const rb = recommendedCodes.has(optionB.value) ? 0 : 1
      if (ra !== rb) return ra - rb
      return Number(optionA.disabled) - Number(optionB.disabled)
    }
    options.sort(order)

    // Mantiene visible la configuración actual inválida, aunque sea una cuenta
    // agrupadora/inactiva o ya no exista en el catálogo, sin convertirla en una
    // opción seleccionable.
    if (code && !options.some(option => option.value === code)) {
      const currentOption = effectiveAccountOptions.find(option => option.code === code)
      options.push({
        value: code,
        label: `${code} · ${currentOption?.name || 'Cuenta configurada'}`,
        description: currentOption
          ? `${accountTypeLabel(currentOption.type)} · ${subtypeLabel(currentOption.subtype)} · ${currentOption.optionState.label}`
          : 'No encontrada en el plan de cuentas',
        disabled: true,
        subtype: String(currentOption?.subtype || '').toUpperCase(),
      })
    }

    const filtered = subtypeFilter === 'ALL'
      ? options
      : options.filter(option => option.subtype === subtypeFilter || option.value === code)
    return filtered
  }, [code, effectiveAccountOptions, recommended, recommendedCodes, subtypeFilter])

  return (
    <div className="min-w-0 flex-1 space-y-1.5">
      <div className="flex min-w-0 items-center gap-2">
        {availableSubtypes.length > 0 && (
          <select
            value={subtypeFilter}
            onChange={(e) => setSubtypeFilter(e.target.value)}
            className="h-9 w-[40%] max-w-[150px] shrink-0 rounded-lg border border-border/50 bg-background px-2 text-[10px] font-bold text-muted-foreground outline-none focus:border-primary/50"
            aria-label={`Filtrar cuentas configuradas para ${field.label} por subtipo`}
            title="Filtrar por subtipo: auxiliares, detalle, grupos..."
          >
            <option value="ALL">Todos</option>
            {availableSubtypes.map((s) => (
              <option key={s} value={s}>{subtypeLabel(s)}</option>
            ))}
          </select>
        )}
        <Combobox
          options={accountSelectOptions}
          value={code || ''}
          onChange={onChange}
          placeholder={`Seleccionar ${field.label.toLowerCase()}`}
          searchPlaceholder="Buscar por código o nombre..."
          maxVisibleOptions={5000}
          className="h-9 min-w-0 flex-1 text-xs"
          ariaLabel={ariaLabel}
          emptyMessage="No se encontraron cuentas con ese código o nombre."
        />
      </div>
      <div className="flex min-w-0 items-center justify-between gap-2">
        {account ? (
          <span className={`min-w-0 truncate text-xs font-medium ${accountTypeMismatch || accountUnavailable ? (accountTypeMismatch ? 'text-amber-600 dark:text-amber-400' : 'text-red-600 dark:text-red-400') : 'text-emerald-700 dark:text-emerald-400'}`} title={`${account.code} · ${account.name}`}>
            {account.code} · {account.name}
            {accountTypeMismatch
              ? ` · Tipo incorrecto: ${accountTypeLabel(account.type)}; se espera ${accountTypeLabel(field.defaultType)}`
              : accountIsGroup
                ? ` · ${accountState?.label || 'Agrupadora'}`
                : accountUnavailable
                  ? ` · ${accountState?.label || 'No seleccionable'}`
                  : configuredValid === false
                    ? ` · ${configuredReason || 'La cuenta no coincide con la función contable'}`
                  : ` · ${subtypeLabel(account.subtype)} · Disponible`}
          </span>
        ) : code ? (
          <span className="text-xs text-red-600 dark:text-red-400">La cuenta no existe en el plan</span>
        ) : topRecommendation ? (
          <span className="inline-flex min-w-0 items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
            <Sparkles className="size-3 shrink-0" />
            <span className="min-w-0 truncate">Recomendación: {topRecommendation.code} · {topRecommendation.name}</span>
          </span>
        ) : (
          <span className="text-xs text-muted-foreground">Código de referencia, no asociado: {field.defaultCode || '—'} · {accountTypeLabel(field.defaultType)}</span>
        )}
      </div>
    </div>
  )
}

/** Campos cuya cuenta la pone la ficha del cliente, proveedor o conductor cuando su vinculación está activa. */
const PARTY_ACCOUNT_FIELDS = [
  { link: 'customers', party: 'cliente', key: 'receivable', modules: ['invoice', 'payment', 'cashSale', 'saleReturn', 'creditNote', 'debitNote'] },
  { link: 'customers', party: 'cliente', key: 'customerReceivable', modules: ['inventoryShortfall'] },
  { link: 'suppliers', party: 'proveedor', key: 'payable', modules: ['purchaseReceipt', 'supplierInvoice', 'supplierCredit', 'paymentMade'] },
  { link: 'employees', party: 'conductor', key: 'driverReceivable', modules: ['inventoryShortfall'] },
] as const

/** Vacíos, estos campos de la nota de débito usan la cuenta de Ventas y Cobros. */
const isAutomaticWhenEmpty = (moduleId: string, key: string) => moduleId === 'debitNote' && (key === 'receivable' || key === 'cash')

/** Campos donde cada producto vinculado manda su propia cuenta. */
const PRODUCT_ACCOUNT_FIELDS: Record<string, string[]> = {
  invoice: ['income', 'cogs'], cashSale: ['income', 'cogs'], creditNote: ['income', 'cogs'], payment: ['cogs'], saleReturn: ['cogs'],
  purchaseReceipt: ['inventory'], supplierInvoice: ['inventory'], supplierCredit: ['inventory'],
}

function AccountMappingOptionsEditor({ codes, field, moduleId, accountsByCode, accountOptions, suggestions, configuredValid, configuredReason, onChange, pending, onPendingChange }: {
  codes: string[]
  field: ModuleField
  moduleId: string
  accountsByCode: Map<string, AccountInfo>
  accountOptions: AccountOption[]
  suggestions: AccountSuggestion[]
  configuredValid?: boolean | null
  configuredReason?: string | null
  onChange: (values: string[]) => void
  pending: boolean
  onPendingChange?: (value: boolean) => void
}) {
  const [addingOption, setAddingOption] = useState(false)
  const links = useAccountLinkSettings().query.data
  const partyField = PARTY_ACCOUNT_FIELDS.find(entry => entry.key === field.key
    && (entry.modules as readonly string[]).includes(moduleId) && links?.[entry.link] === true)
  const partyBase = Boolean(partyField)
  const automatic = !codes.length && isAutomaticWhenEmpty(moduleId, field.key)
  const byProduct = links?.products === true && PRODUCT_ACCOUNT_FIELDS[moduleId]?.includes(field.key)
  const displayedCodes = partyBase
    ? [codes[0] || '']
    : codes.length
      ? [...codes, ...(addingOption ? [''] : [])]
      : addingOption ? ['', ''] : ['']
  const updateOption = (index: number, value: string) => {
    if (partyBase) { onChange(value ? [value] : []); return }
    const next = [...codes]
    if (index >= next.length) next.push(value)
    else next[index] = value
    setAddingOption(false)
    onChange([...new Set(next.filter(Boolean))])
  }
  const removeOption = (index: number) => {
    setAddingOption(false)
    onChange(codes.filter((_, currentIndex) => currentIndex !== index))
  }

  return (
    <div className="flex min-w-0 flex-col gap-3 rounded-2xl border border-border/60 bg-card p-4 shadow-sm transition-colors hover:border-primary/30">
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <Badge variant="outline" className={cn(
            'shrink-0 text-[10px] font-bold',
            field.side === 'debit' && 'border-orange-500/25 bg-orange-500/10 text-orange-700 dark:text-orange-300',
            field.side === 'credit' && 'border-blue-500/25 bg-blue-500/10 text-blue-700 dark:text-blue-300',
            field.side === 'both' && 'border-primary/25 bg-primary/10 text-primary',
          )}>
            {postingSideLabel(field.side)}
          </Badge>
          <h4 className="min-w-0 text-sm font-bold leading-5 text-foreground">{partyField ? `Cuenta del ${partyField.party}` : field.label}</h4>
        </div>
        <Badge variant="outline" className="max-w-full shrink-0 text-[10px] font-medium text-muted-foreground">
          {field.anyType ? 'Cualquier tipo de cuenta' : `Espera: ${accountTypeLabel(field.defaultType)}`}
        </Badge>
      </div>
      <p className="text-xs leading-5 text-muted-foreground">
        {partyField ? `Cada asiento va a la cuenta vinculada en la ficha del ${partyField.party}. Aquí solo se elige una cuenta base, que indica a qué grupo pertenecen.` : field.description}
      </p>
      {automatic && (
        <p className="rounded-xl border border-primary/20 bg-primary/5 px-3 py-2 text-xs leading-5 text-muted-foreground">
          Automática: vacía usa la cuenta de Ventas y Cobros. No necesita llenarla.
        </p>
      )}
      {byProduct && (
        <p className="rounded-xl border border-primary/20 bg-primary/5 px-3 py-2 text-xs leading-5 text-muted-foreground">
          Cada producto vinculado usa su propia cuenta. Estas quedan como base y para los productos sin vínculo.
        </p>
      )}
      {isBankParentMapping(moduleId, field.key) && (
        <p className="rounded-xl border border-primary/20 bg-primary/5 px-3 py-2 text-xs leading-5 text-muted-foreground">
          Esta es la cuenta mayor; cada banco hijo recibirá el asiento y su saldo se consolidará aquí.
        </p>
      )}
      <div className="min-w-0 space-y-2">
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-semibold text-foreground">{partyBase ? 'Cuenta base del grupo' : 'Cuentas configuradas'}</p>
          {!partyBase && <Badge variant="secondary" className="text-[10px]">
            {codes.length} {codes.length === 1 ? 'cuenta' : 'cuentas'}
          </Badge>}
        </div>
        {displayedCodes.map((code, index) => (
          <div key={`${field.key}-${index}`} className="flex min-w-0 items-start gap-2 rounded-xl border border-border/50 bg-background/70 p-2">
            <AccountCodeInput
              code={code}
              field={field}
              moduleId={moduleId}
              account={accountsByCode.get(code)}
              accountOptions={accountOptions}
              suggestions={partyBase || automatic ? [] : suggestions}
              configuredValid={partyBase || automatic ? null : configuredValid}
              configuredReason={partyBase || automatic ? null : configuredReason}
              ariaLabel={`Cuenta ${index + 1} configurada para ${field.label}`}
              onChange={value => updateOption(index, value)}
            />
            {!partyBase && <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-9 shrink-0 text-muted-foreground hover:text-destructive"
              onClick={() => removeOption(index)}
              aria-label={`Quitar cuenta ${code || index + 1} configurada para ${field.label}`}
              title="Quitar cuenta"
            >
              <Trash2 className="size-4" />
            </Button>}
          </div>
        ))}
      </div>
      {!partyBase && <Button
        type="button"
        variant="outline"
        size="sm"
        className="h-9 w-full rounded-xl text-xs sm:w-fit"
        onClick={() => setAddingOption(true)}
        aria-label={`Agregar cuenta configurada para ${field.label}`}
      >
        <Plus className="mr-2 size-4" /> Agregar cuenta
      </Button>}
      {onPendingChange && (
        <label className="flex min-w-0 items-start gap-3 rounded-xl border border-border/50 bg-background/70 p-3">
          <Switch checked={pending} onCheckedChange={onPendingChange} aria-label={`Dejar pendiente de conciliación contable: ${field.label}`} />
          <span className="min-w-0 space-y-0.5">
            <span className="block text-xs font-semibold text-foreground">Pendiente de conciliación contable</span>
            <span className="block text-xs leading-5 text-muted-foreground">El documento se envía, pero su asiento queda en borrador en el Libro Diario hasta que contabilidad defina las cuentas.</span>
          </span>
        </label>
      )}
    </div>
  )
}

type QuickSetupModule = { id: string; label: string; fields: ModuleField[] }

function AccountMappingQuickSetupDialog({
  open,
  onOpenChange,
  modules,
  accountMappings,
  accountsByCode,
  suggestions,
  loading,
  error,
  saving,
  onApply,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  modules: QuickSetupModule[]
  accountMappings: Record<string, Record<string, string | string[]>>
  accountsByCode: Map<string, AccountInfo>
  suggestions: SuggestedAccountsResponse['mappings']
  loading: boolean
  error?: string
  saving: boolean
  onApply: (patches: AccountMappingPatch[]) => void
}) {
  const fields = useMemo(() => modules.flatMap(module => module.fields.map(field => ({ module, field }))), [modules])
  const fieldId = (moduleId: string, fieldKey: string) => `${moduleId}.${fieldKey}`
  const matchesFor = (moduleId: string, fieldKey: string) =>
    [...(suggestions?.[moduleId]?.[fieldKey]?.matches || [])]
      .sort((left, right) => right.score - left.score || left.code.localeCompare(right.code))
  const fallbackAccountsFor = (moduleId: string, field: ModuleField) => {
    const ignoredWords = new Set(['a', 'al', 'con', 'cuenta', 'cuentas', 'de', 'del', 'el', 'en', 'la', 'las', 'los', 'para', 'por', 'un', 'una'])
    const fieldTerms = new Set(
      normalizeText(`${field.label} ${field.defaultName}`).split(' ').filter(term => term.length > 2 && !ignoredWords.has(term)),
    )
    const scoreName = (account: AccountInfo) => normalizeText(`${account.name} ${account.detailType || ''} ${account.subtype || ''}`)
      .split(' ')
      .filter(term => fieldTerms.has(term)).length

    return Array.from(accountsByCode.values())
      .filter(account => !getAccountOptionState(account, field, moduleId).disabled)
      .sort((left, right) => scoreName(right) - scoreName(left) || left.code.localeCompare(right.code))
  }
  const bestCandidateCodeFor = (moduleId: string, field: ModuleField) => {
    return matchesFor(moduleId, field.key).find(match => match.autoSelect)?.code || ''
  }
  const hasValidCurrentMapping = (moduleId: string, field: ModuleField) => {
    const currentCode = getPrimaryMappingCode(accountMappings[moduleId]?.[field.key])
    const currentAccount = accountsByCode.get(currentCode)
    const configuredValid = suggestions?.[moduleId]?.[field.key]?.configuredValid
    return Boolean(currentAccount
      && !getAccountOptionState(currentAccount, field, moduleId).disabled
      && configuredValid !== false)
  }
  const buildInitialSelection = () => {
    const nextCodes: Record<string, string> = {}
    for (const { module, field } of fields) {
      const id = fieldId(module.id, field.key)
      nextCodes[id] = hasValidCurrentMapping(module.id, field) ? '' : bestCandidateCodeFor(module.id, field)
    }
    return nextCodes
  }
  const [selectedCodes, setSelectedCodes] = useState(buildInitialSelection)
  const [search, setSearch] = useState('')

  const filteredFields = useMemo(() => {
    const query = normalizeText(search)
    if (!query) return fields
    return fields.filter(({ module, field }) => normalizeText(`${module.label} ${field.label} ${field.key}`).includes(query))
  }, [fields, search])

  const getCurrentCode = (moduleId: string, field: ModuleField) => getPrimaryMappingCode(accountMappings[moduleId]?.[field.key])
  const patches = fields.flatMap(({ module, field }) => {
    const id = fieldId(module.id, field.key)
    const currentCode = getCurrentCode(module.id, field)
    const selectedCode = selectedCodes[id]
    return selectedCode && selectedCode !== currentCode
      ? [{ moduleId: module.id, fieldKey: field.key, value: selectedCode }]
      : []
  })

  const completeWithBestOptions = () => {
    const nextCodes = { ...selectedCodes }
    for (const { module, field } of fields) {
      const id = fieldId(module.id, field.key)
      nextCodes[id] = hasValidCurrentMapping(module.id, field) ? '' : bestCandidateCodeFor(module.id, field)
    }
    setSelectedCodes(nextCodes)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[calc(100%-1rem)] !max-w-[min(96vw,1180px)] max-h-[92dvh] gap-4 overflow-hidden p-4 sm:p-6">
        <DialogHeader className="pr-8 text-left">
          <DialogTitle className="flex items-center gap-2 text-base font-black">
            <Sparkles className="size-4 shrink-0 text-primary" /> Configuración rápida por asociación
          </DialogTitle>
          <DialogDescription>
            Elige la cuenta que se usará en cada campo. Las coincidencias ambiguas o provisionales muestran un aviso para que las revises antes de aplicar el lote.
          </DialogDescription>
        </DialogHeader>

        <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative min-w-0 flex-1">
            <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={search} onChange={event => setSearch(event.target.value)} placeholder="Buscar módulo o campo..." className="h-9 pl-9 text-xs" aria-label="Buscar campo contable" />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="outline" onClick={completeWithBestOptions} disabled={loading || saving}>
              <Check className="size-3.5" /> Completar con mejores opciones
            </Button>
            <span className="self-center text-[10px] font-bold text-muted-foreground" aria-live="polite">
              {patches.length} cambio{patches.length === 1 ? '' : 's'} por aplicar
            </span>
          </div>
        </div>

        {loading && (
          <div className="flex items-center gap-2 rounded-xl border border-border/40 bg-muted/20 p-4 text-xs text-muted-foreground" role="status">
            <Loader2 className="size-4 animate-spin" /> Analizando el plan de cuentas...
          </div>
        )}
        {error && !loading && <p className="rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-xs text-destructive" role="alert">{error}</p>}
        {!loading && !error && fields.length > 0 && (
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain pr-1">
            {filteredFields.length === 0 && <p className="rounded-xl border border-border/40 p-4 text-center text-xs text-muted-foreground">No hay campos que coincidan con la búsqueda.</p>}
            {modules.map(module => {
              const moduleFields = filteredFields.filter(entry => entry.module.id === module.id)
              if (moduleFields.length === 0) return null
              return (
                <section key={module.id} className="space-y-2" aria-labelledby={`quick-setup-${module.id}`}>
                  <h3 id={`quick-setup-${module.id}`} className="sticky top-0 z-10 rounded-lg bg-background/95 py-1 text-xs font-black uppercase tracking-wide text-primary backdrop-blur">{module.label}</h3>
                  <div className="grid min-w-0 grid-cols-1 gap-2 xl:grid-cols-2">
                    {moduleFields.map(({ field }) => {
                      const id = fieldId(module.id, field.key)
                      const currentCode = getCurrentCode(module.id, field)
                      const currentAccount = accountsByCode.get(currentCode)
                      const currentState = currentAccount ? getAccountOptionState(currentAccount, field, module.id) : null
                      const currentMapping = suggestions?.[module.id]?.[field.key]
                      const matches = matchesFor(module.id, field.key)
                      const fallbackAccounts = matches.length === 0 ? fallbackAccountsFor(module.id, field) : []
                      const selectedCode = selectedCodes[id] || ''
                      const topScore = matches[0]?.score
                      const tiedTopMatches = topScore === undefined ? [] : matches.filter(match => match.score === topScore)
                      const isTie = tiedTopMatches.length > 1
                      const options = matches.length > 0
                        ? matches.map(match => ({
                            value: match.code,
                            label: `${match.code} · ${match.name}`,
                            description: `${match.reason} · puntaje ${match.score}`,
                            disabled: false,
                          }))
                        : fallbackAccounts.map(account => ({
                            value: account.code,
                            label: `${account.code} · ${account.name}`,
                            description: 'Opción provisional compatible por tipo; revisa antes de aplicar.',
                            disabled: false,
                          }))
                      if (currentCode && !options.some(option => option.value === currentCode)) {
                        options.push({
                          value: currentCode,
                          label: `${currentCode} · ${currentAccount?.name || 'Cuenta actual'}`,
                          description: currentAccount ? `Cuenta actual · ${currentState?.label || 'Revisar disponibilidad'}` : 'Cuenta actual no encontrada en el plan',
                          disabled: !currentAccount || Boolean(currentState?.disabled),
                        })
                      }
                      const selectedAccount = accountsByCode.get(selectedCode)
                      const selectedMatch = matches.find(match => match.code === selectedCode)
                      return (
                        <article key={field.key} className="min-w-0 rounded-xl border border-border/50 bg-card p-3">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-xs font-bold">{field.label}</span>
                              <Badge variant="outline" className="text-[9px]">{postingSideLabel(field.side)}</Badge>
                              <Badge variant="outline" className="text-[9px]">{accountTypeLabel(field.defaultType)}</Badge>
                            </div>
                            <p className="mt-1 break-words text-[10px] text-muted-foreground">
                              Actual: {currentCode ? `${currentCode} · ${currentAccount?.name || 'No está en el plan'}` : 'Sin cuenta'}
                              {currentMapping?.configuredValid === false
                                ? ` · Inválida: ${currentMapping.configuredReason || 'no coincide con el tipo o función esperados'}`
                                : currentState ? ` · ${currentState.disabled ? currentState.label : 'Válida'}` : ''}
                            </p>
                            {matches.length > 0 ? (
                              <div className="mt-1 space-y-0.5 text-[10px]">
                                {isTie ? (
                                  <p className="font-semibold text-amber-600">
                                    Empate entre las mejores opciones (puntaje {topScore}).
                                    {selectedCode && selectedCode !== currentCode
                                      ? ` Se eligió provisionalmente ${selectedCode} · ${selectedAccount?.name || 'cuenta seleccionada'}; revisa si corresponde.`
                                      : ' Revisa cuál corresponde antes de aplicar.'}
                                    {' '}Si ninguna es adecuada, crea la cuenta correcta o selecciona otra.
                                  </p>
                                ) : (
                                  <p className={`font-semibold ${matches[0].autoSelect ? 'text-emerald-600' : 'text-amber-600'}`}>
                                    {matches[0].autoSelect ? 'Coincidencia clara' : 'Posible coincidencia para revisar'}: {matches[0].code} · {matches[0].name}
                                  </p>
                                )}
                                {(isTie ? tiedTopMatches : matches.slice(0, 1)).map(match => (
                                  <p key={match.code} className="break-words text-muted-foreground">{match.reason} · puntaje {match.score}</p>
                                ))}
                              </div>
                            ) : (
                              <p className="mt-1 text-[10px] font-semibold text-amber-600">
                                {fallbackAccounts.length === 0
                                  ? 'No encontramos una cuenta activa y contabilizable del tipo esperado. Crea la cuenta adecuada en el plan o elige otra compatible antes de configurar este campo.'
                                  : selectedCode && selectedCode !== currentCode
                                    ? `No encontramos coincidencia clara por nombre. Se eligió ${selectedCode} · ${selectedAccount?.name || 'una cuenta compatible'} como opción provisional; revisa si corresponde. Puede que necesites crear la cuenta adecuada o seleccionar otra.`
                                    : currentState && !currentState.disabled
                                      ? 'No encontramos coincidencia clara por nombre. La cuenta actual se conserva; si quieres cambiarla, revisa las opciones compatibles. Puede que necesites crear la cuenta adecuada o seleccionar otra.'
                                      : 'No encontramos coincidencia clara por nombre. Elige una opción compatible y revísala; puede que necesites crear la cuenta adecuada o seleccionar otra.'}
                              </p>
                            )}
                            <div className="mt-2 flex min-w-0 flex-col gap-1.5">
                              <Combobox
                                options={options}
                                value={selectedCode}
                                onChange={value => setSelectedCodes(current => ({ ...current, [id]: value }))}
                                disabled={saving || options.length === 0}
                                placeholder="Elegir cuenta recomendada"
                                searchPlaceholder="Buscar recomendación..."
                                ariaLabel={`Cuenta recomendada para ${module.label}: ${field.label}`}
                                emptyMessage="No hay cuentas compatibles por tipo; crea una cuenta o elige otra del plan."
                                className="h-8 w-full min-w-0 text-[10px]"
                              />
                              {selectedCode && selectedCode !== currentCode && (
                                <p className="w-full min-w-0 break-words rounded-md border border-primary/20 bg-primary/5 px-2 py-1 text-[10px] font-semibold text-primary">
                                  Se aplicará: {selectedCode} · {selectedAccount?.name || selectedMatch?.name || 'Cuenta seleccionada'}
                                </p>
                              )}
                            </div>
                          </div>
                        </article>
                      )
                    })}
                  </div>
                </section>
              )
            })}
          </div>
        )}

        <DialogFooter className="border-t border-border/30 pt-3">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>Cancelar</Button>
          <Button type="button" onClick={() => onApply(patches)} disabled={loading || Boolean(error) || saving || patches.length === 0}>
            {saving && <Loader2 className="size-4 animate-spin" />}
            Aplicar {patches.length} asociación{patches.length === 1 ? '' : 'es'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

type ConnectionModule = {
  id: string
  label: string
  fields: ModuleField[]
  description: string
}

export function ConfiguracionContableView() {
  const { canPerform, user } = useAuth()
  const tenantToday = todayIso(user?.clientTenant?.timeZone)
  const canEditAccounting = canPerform('ACCOUNTING_CONFIG', 'edit')
  const anyAccountType = useAllowAnyAccountType()
  const [costCentersOpen, setCostCentersOpen] = useState(false)
  const canImportAccounting = canPerform('ACCOUNTING_CONFIG', 'import')
  const canExportAccounting = canPerform('ACCOUNTING_CONFIG', 'export')
  const canReadAccountingJournals = canPerform('ACCOUNTING_JOURNAL', 'read')
  const canCreateAccountingJournals = canPerform('ACCOUNTING_JOURNAL', 'create')
  const [saving, setSaving] = useState(false)
  const [seeding, setSeeding] = useState(false)

  const [autoGenEnabled, setAutoGenEnabled] = useState(true)
  const [defaultCurrency, setDefaultCurrency] = useState('NIO')
  const [taxRate, setTaxRate] = useState(15)
  const [industry, setIndustry] = useState('RETAIL')
  const [accountMappings, setAccountMappings] = useState<Record<string, any>>({})
  const accountMappingsRef = useRef<Record<string, any>>({})
  const accountMappingSaveQueueRef = useRef<Promise<void>>(Promise.resolve())
  const [customModules, setCustomModules] = useState<ConnectionModule[]>([])
  const [quickSetupOpen, setQuickSetupOpen] = useState(false)
  const [pendingFields, setPendingFields] = useState<string[]>([])
  const dinicoEnabled = useEnabledTenantFeatures().has('SALES_DINICO_CASH_FORMS')
  const configQuery = useAccountingQuery<any>(['config'], async (signal) => contabilidadService.getConfig(signal))
  const customerLoansConfigQuery = useAccountingQuery<any>(['customer-loans-config'], async signal => {
    const response: any = await customersService.getCustomerLoansConfig(signal)
    return response?.data?.data ?? response?.data ?? response
  }, { staleTime: 30_000 })
  const customerLoansEnabled = customerLoansConfigQuery.data?.enabled === true
  const creditNoteDetailEnabled = useSalesGeneralSettings().data?.creditNoteDetailEnabled === true
  const accountsQuery = useAccountingQuery<any[]>(['accounts'], async (signal) => accountingList(await contabilidadService.getChartOfAccounts(false, signal)))
  const connectionsQuery = useAccountingQuery<any>(['connections'], async (signal) => contabilidadService.testConnections(signal), { enabled: false, staleTime: 30_000 })
  const suggestedAccountsQuery = useAccountingQuery<SuggestedAccountsResponse>(
    ['suggested-accounts'],
    async signal => contabilidadService.getSuggestedAccounts(signal),
    { enabled: Boolean(configQuery.data), staleTime: 30_000 },
  )
  const openingBalancePreviewQuery = useAccountingQuery<any>(
    ['opening-balance-accounting-preview'],
    async signal => contabilidadService.getOpeningBalanceAccountingPreview(signal),
    { enabled: canReadAccountingJournals, staleTime: 30_000 },
  )
  const loading = configQuery.isLoading
  const connections = connectionsQuery.data
  const connectionsLoading = connectionsQuery.isFetching
  const allAccounts = useMemo(() => {
    const flat: AccountInfo[] = []
    const flatten = (items: any[]) => items.forEach(item => {
      flat.push({
        id: item.id,
        code: item.code,
        name: item.name,
        type: item.type,
        subtype: item.subtype,
        detailType: item.detailType ?? (item.type === 'INCOME' || item.type === 'EXPENSE' ? 'INCOME_STATEMENT' : 'BALANCE_SHEET'),
        parentId: item.parentId,
        isLeaf: !(item.children?.length),
        isActive: item.isActive,
        acceptsPostings: item.acceptsPostings,
      })
      if (item.children) flatten(item.children)
    })
    flatten(accountsQuery.data || [])
    return flat
  }, [accountsQuery.data])

  const [accountMappingsExpanded, setAccountMappingsExpanded] = useState(false)
const [mappingsSearch, setMappingsSearch] = useState('')
  const [salesExpanded, setSalesExpanded] = useState(false)
  const [expandedSalesModules, setExpandedSalesModules] = useState<Set<string>>(() => new Set())
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set())
  const [expandedConnectionCards, setExpandedConnectionCards] = useState<Set<string>>(() => new Set())
  const [activityExpanded, setActivityExpanded] = useState(false)
  const [openingCutoffDate, setOpeningCutoffDate] = useState(() => {
    return tenantToday
  })
  const [openingPostConfirmOpen, setOpeningPostConfirmOpen] = useState(false)
  const [postingOpeningBalances, setPostingOpeningBalances] = useState(false)

  useEffect(() => {
    const res = configQuery.data
    if (!res) return
      const cfg = res?.config || res || {}
      setAutoGenEnabled(cfg.autoGenEnabled ?? true)
      setDefaultCurrency(cfg.defaultCurrency || 'NIO')
      setTaxRate(cfg.taxRate ?? 15)
      setIndustry(cfg.industry || 'RETAIL')
      const configuredMappings = cfg.accountMappings || {}
       const configuredOptions = cfg.accountMappingOptions || {}
      const defaultMappings = getDefaultAccountMappings()
       const mergedMappings: Record<string, Record<string, string[]>> = { ...defaultMappings }
       const moduleIds = new Set([...Object.keys(configuredMappings), ...Object.keys(configuredOptions)])
       moduleIds.forEach(moduleId => {
         const legacyMapping = configuredMappings[moduleId] || {}
         const optionsMapping = configuredOptions[moduleId] || {}
         const fieldKeys = new Set([...Object.keys(legacyMapping), ...Object.keys(optionsMapping)])
         mergedMappings[moduleId] = { ...(mergedMappings[moduleId] || {}) }
         fieldKeys.forEach(fieldKey => {
           mergedMappings[moduleId][fieldKey] = getMappingCodes(optionsMapping[fieldKey] ?? legacyMapping[fieldKey])
         })
      })
      // Compatibilidad con la configuración anterior, que agrupaba IR y todas
      // las retenciones en `withholdingPayable`. La cuenta histórica se usa
      // como IR hasta que el usuario configure las cuentas separadas.
       const legacySupplierWithholding = mergedMappings?.supplierInvoice?.withholdingPayable
      if (legacySupplierWithholding && !configuredMappings?.supplierInvoice?.irWithholdingPayable) {
        mergedMappings.supplierInvoice.irWithholdingPayable = legacySupplierWithholding
      }
      if (mergedMappings.supplierInvoice) {
         const { withholdingPayable: _legacyWithholding, ...supplierInvoiceMapping } = mergedMappings.supplierInvoice
        mergedMappings.supplierInvoice = supplierInvoiceMapping
        // Las configuraciones anteriores usaban `supplierInvoice` para el
        // mismo asiento. Se muestran y editan ahora bajo el evento correcto:
        // recepción de compra pagada.
        mergedMappings.purchaseReceipt = {
          ...supplierInvoiceMapping,
          ...(mergedMappings.purchaseReceipt || {}),
        }
        delete mergedMappings.purchaseReceipt.inventory
        delete mergedMappings.purchaseReceipt.inTransit
      }
      accountMappingsRef.current = mergedMappings
      setAccountMappings(mergedMappings)
      setCustomModules(cfg.customModules || [])
      setPendingFields(Array.isArray(cfg.pendingReconciliationFields) ? cfg.pendingReconciliationFields : [])
  }, [configQuery.data])

  useEffect(() => {
    accountMappingsRef.current = accountMappings
  }, [accountMappings])

  useEffect(() => {
    if (configQuery.error) toast.error(configQuery.error.message || 'Error al cargar configuración')
  }, [configQuery.error])

  const loadConfig = () => configQuery.refetch()
  const loadAccounts = () => accountsQuery.refetch()
  const loadConnections = () => connectionsQuery.refetch()

  const postOpeningBalanceAccounting = async () => {
    if (!canCreateAccountingJournals || !openingCutoffDate) return
    setPostingOpeningBalances(true)
    try {
      const result = await contabilidadService.postOpeningBalanceAccounting(openingCutoffDate)
      const posted = Number(result?.customerOpeningsPosted || 0) + Number(result?.supplierOpeningsPosted || 0)
        + Number(result?.customerPaymentsPosted || 0) + Number(result?.supplierPaymentsPosted || 0)
      toast.success(`Regularización completada: ${posted} asientos creados; ${Number(result?.skippedExisting || 0)} ya existían.`)
      setOpeningPostConfirmOpen(false)
      await openingBalancePreviewQuery.refetch()
    } catch (error: any) {
      toast.error(error?.response?.data?.message || error?.message || 'No se pudieron regularizar los saldos iniciales')
    } finally {
      setPostingOpeningBalances(false)
    }
  }

  const handleSave = async () => {
    if (!canEditAccounting) return
    const actionToken = beginNotificationAction()
    setSaving(true)
    try {
      const payload = { autoGenEnabled, defaultCurrency, taxRate, industry, customModules }
      await contabilidadService.updateConfig(payload)
      toast.success('Configuración guardada. El motor usará estas cuentas en adelante.')
      completeNotificationAction(actionToken)
    } catch (e: any) {
      toast.error(e?.response?.data?.message || e?.message || 'Error al guardar configuración contable')
      failNotificationAction(actionToken)
    } finally {
      setSaving(false)
    }
  }

  const persistAccountMappings = useCallback((
    nextMappings: Record<string, any>,
    patch?: { moduleId: string; fieldKey: string; value: string },
  ) => {
    if (!canEditAccounting) return Promise.resolve()
    const saveTask = accountMappingSaveQueueRef.current
      .catch(() => undefined)
      .then(async () => {
        const actionToken = beginNotificationAction()
        setSaving(true)
        try {
          await contabilidadService.updateConfig({
            autoGenEnabled,
            defaultCurrency,
            taxRate,
            industry,
            accountMappings: Object.fromEntries(Object.entries(nextMappings).map(([moduleId, fields]) => [
              moduleId,
              Object.fromEntries(Object.entries(fields || {}).map(([fieldKey, values]) => [fieldKey, getPrimaryMappingCode(values)])),
            ])),
            accountMappingOptions: nextMappings,
            ...(patch?.value ? { accountMappingPatch: patch } : {}),
            customModules,
          })
          toast.success('Cuenta contable guardada automáticamente', { id: 'account-mapping-save' })
          completeNotificationAction(actionToken)
        } catch (error: any) {
          toast.error(
            error?.response?.data?.message || error?.message || 'No se pudo guardar la cuenta contable',
            { id: 'account-mapping-save' },
          )
          failNotificationAction(actionToken)
        } finally {
          setSaving(false)
        }
      })
    accountMappingSaveQueueRef.current = saveTask
    return saveTask
  }, [autoGenEnabled, defaultCurrency, taxRate, industry, customModules, canEditAccounting])

  const handleSeedConfig = async () => {
    if (!canEditAccounting) return
    setSeeding(true)
    try {
      await contabilidadService.seedConfig()
      toast.success('Configuración restablecida a valores por defecto')
      loadConfig()
    } catch (e: any) {
      toast.error(e?.response?.data?.message || e?.message || 'Error al restablecer')
    } finally {
      setSeeding(false)
    }
  }

  const updateMapping = (moduleId: string, fieldKey: string, values: string[]) => {
    if (!canEditAccounting) return
    const module = allModuleDefs.find(item => item.id === moduleId)
    const field = module?.fields.find(item => item.key === fieldKey)
    for (const value of values) {
      const account = allAccounts.find(item => item.code === value)
      const optionState = field && account ? getAccountOptionState(account, field, moduleId) : undefined
      if (account && optionState?.disabled) {
        toast.error(`No se puede seleccionar ${account.code}: ${optionState.label}`)
        return
      }
    }

    const next = {
      ...accountMappingsRef.current,
      [moduleId]: {
        ...(accountMappingsRef.current[moduleId] || {}),
        [fieldKey]: values,
      },
    }
    accountMappingsRef.current = next
    setAccountMappings(next)
    void persistAccountMappings(next, { moduleId, fieldKey, value: getPrimaryMappingCode(values) })
  }

  const togglePending = async (fieldIdentity: string, value: boolean) => {
    if (!canEditAccounting) return
    const previous = pendingFields
    const next = value ? [...new Set([...previous, fieldIdentity])] : previous.filter(item => item !== fieldIdentity)
    setPendingFields(next)
    try {
      await contabilidadService.updateConfig({ pendingReconciliationFields: next })
      toast.success(value ? 'Quedará pendiente de conciliación contable' : 'Volverá a contabilizarse automáticamente')
    } catch (error) {
      setPendingFields(previous)
      toast.error((error as Error)?.message || 'No se pudo guardar el cambio')
    }
  }

  const pendingProps = (moduleId: string, fieldKey: string, builtin: boolean) => ({
    pending: pendingFields.includes(`${moduleId}.${fieldKey}`),
    onPendingChange: builtin && canEditAccounting && !NO_PENDING_MODULE_IDS.has(moduleId)
      ? (value: boolean) => void togglePending(`${moduleId}.${fieldKey}`, value)
      : undefined,
  })

  const toggleGroup = (id: string) => {
    if (!expandedGroups.has(id)) setExpandedConnectionCards(new Set())
    setExpandedGroups(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id); else next.add(id)
      return next
    })
  }

  const toggleConnectionCard = (id: string) => {
    setExpandedConnectionCards(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id); else next.add(id)
      return next
    })
  }

  const toggleSalesModule = (id: string) => {
    setExpandedSalesModules(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id); else next.add(id)
      return next
    })
  }

  const toggleSalesSections = () => {
    if (!salesExpanded) setExpandedSalesModules(new Set())
    setSalesExpanded(!salesExpanded)
  }

  const removeCustomModule = (id: string) => {
    if (!canEditAccounting) return
    setCustomModules(prev => prev.filter(m => m.id !== id))
    setAccountMappings(prev => {
      const next = { ...prev }
      delete next[id]
      return next
    })
  }

  const addCustomField = (moduleId: string) => {
    if (!canEditAccounting) return
    setCustomModules(prev => prev.map(m => {
      if (m.id !== moduleId) return m
      const key = `field${m.fields.length + 1}`
      return {
        ...m,
        fields: [...m.fields, { key, label: 'Nuevo Campo', side: 'debit' as const, description: '', defaultCode: '1000', defaultName: 'Cuenta', defaultType: 'ASSET' as 'ASSET' }],
      }
    }))
    setAccountMappings(prev => ({
      ...prev,
      [moduleId]: { ...prev[moduleId], [`field${(customModules.find(m => m.id === moduleId)?.fields.length || 0) + 1}`]: '1000' },
    }))
  }

  const removeCustomField = (moduleId: string, fieldKey: string) => {
    if (!canEditAccounting) return
    setCustomModules(prev => prev.map(m => {
      if (m.id !== moduleId) return m
      return { ...m, fields: m.fields.filter(f => f.key !== fieldKey) }
    }))
    setAccountMappings(prev => {
      const next = { ...prev }
      if (next[moduleId]) {
        const mod = { ...next[moduleId] }
        delete mod[fieldKey]
        next[moduleId] = mod
      }
      return next
    })
  }

  const handlePreviewCatalog = async (ind: string) => {
    if (!ind) return
    try {
      const res = await contabilidadService.getDefaultAccountsByIndustry(ind)
      setPreviewAccounts(Array.isArray(res) ? res : [])
      setShowPreviewCatalog(true)
    } catch (e: any) {
      toast.error(e?.response?.data?.message || e?.message || 'Error al obtener catálogo')
    }
  }

  const handleImportCatalog = async () => {
    if (!canImportAccounting) return
    if (!industry) { toast.error('Selecciona una industria'); return }
    try {
      const res = await contabilidadService.importDefaultsWithHierarchy(industry)
      toast.success(res?.message || 'Catálogo importado')
      loadAccounts()
      setShowPreviewCatalog(false)
    } catch (e: any) {
      toast.error(e?.response?.data?.message || e?.message || 'Error al importar')
    }
  }

  const handleExportAccounts = async () => {
    if (!canExportAccounting) return
    try {
      const raw = await contabilidadService.exportAccounts()
      if (!Array.isArray(raw) || raw.length === 0) throw new Error('El servidor no devolvió cuentas para exportar')
      downloadXlsx('plan_cuentas.xlsx', raw)
      toast.success('Plan de cuentas exportado en Excel (.xlsx)')
    } catch (e: any) {
      toast.error(e?.response?.data?.message || e?.message || 'Error al exportar')
    }
  }

  const handleDownloadTemplate = () => {
    if (!canExportAccounting) return
    downloadXlsx('plantilla_cuentas.xlsx', templateRows())
    toast.success('Plantilla descargada en Excel (.xlsx)')
  }

  const [showPreviewCatalog, setShowPreviewCatalog] = useState(false)
  const [previewAccounts, setPreviewAccounts] = useState<any[]>([])

  // builtin + custom modules combined for display
  const allModuleDefs = useMemo(() => {
    const activeModules = (user?.managerMode && Array.isArray(user.managerEnabledModules)
      ? user.managerEnabledModules
      : user?.enabledModules || []).map(module => String(module).toUpperCase())
    const builtins = BUILTIN_MODULES.filter(m => !OPERATIONAL_ONLY_MODULE_IDS.has(m.id)
      && isMappedModuleEnabled(m.id, activeModules)
      && (m.id !== 'customerLoan' || customerLoansEnabled)
      && (m.id !== 'debitNote' || creditNoteDetailEnabled || dinicoEnabled)).map(m => ({
      ...m,
      isBuiltin: true as const,
      fields: m.id === 'saleReturn'
        ? [...m.fields, ...(creditNoteDetailEnabled ? CREDIT_NOTE_DETAIL_FIELDS : []), ...(dinicoEnabled ? [DELIVERY_LOSS_FIELD] : [])]
        : m.fields,
    }))
    const customs = customModules.map(m => ({
      id: m.id,
      label: m.label,
      icon: Network,
      description: m.description,
      isBuiltin: false as const,
      fields: m.fields,
    }))
    return [...builtins, ...customs]
  }, [customModules, customerLoansEnabled, user?.enabledModules, user?.managerEnabledModules, user?.managerMode, creditNoteDetailEnabled, dinicoEnabled])
  const standardModuleDefs = allModuleDefs.filter(module => module.isBuiltin)
  const suggestionsForField = (moduleId: string, fieldKey: string) =>
    suggestedAccountsQuery.data?.mappings?.[moduleId]?.[fieldKey]?.matches || []
  const suggestionDetailsForField = (moduleId: string, fieldKey: string) =>
    suggestedAccountsQuery.data?.mappings?.[moduleId]?.[fieldKey]
  const openQuickSetup = async () => {
    if (!canEditAccounting || allAccounts.length === 0) return
    setAccountMappingsExpanded(true)
    await Promise.all([accountsQuery.refetch(), suggestedAccountsQuery.refetch()])
    setQuickSetupOpen(true)
  }
  const applyQuickSetupPatches = async (patches: AccountMappingPatch[]) => {
    if (!canEditAccounting || patches.length === 0) return
    const saveTask = accountMappingSaveQueueRef.current
      .catch(() => undefined)
      .then(async () => {
        const actionToken = beginNotificationAction()
        setSaving(true)
        try {
          await contabilidadService.updateConfig({ accountMappingPatches: patches })
          const nextMappings = { ...accountMappingsRef.current }
          for (const patch of patches) {
            nextMappings[patch.moduleId] = {
              ...(nextMappings[patch.moduleId] || {}),
              [patch.fieldKey]: [patch.value],
            }
          }
          accountMappingsRef.current = nextMappings
          setAccountMappings(nextMappings)
          toast.success(`${patches.length} asociación${patches.length === 1 ? '' : 'es'} contable${patches.length === 1 ? '' : 's'} guardada${patches.length === 1 ? '' : 's'}`)
          completeNotificationAction(actionToken)
          setQuickSetupOpen(false)
          await Promise.all([configQuery.refetch(), suggestedAccountsQuery.refetch()])
        } catch (error: any) {
          toast.error(error?.response?.data?.message || error?.message || 'No se pudieron guardar las asociaciones contables')
          failNotificationAction(actionToken)
        } finally {
          setSaving(false)
        }
      })
    accountMappingSaveQueueRef.current = saveTask
    await saveTask
  }

  const accountsByCode = useMemo(() => new Map(allAccounts.map(account => [account.code, account])), [allAccounts])
  const accountOptionsByType = useMemo(() => {
    const expectedTypes = new Set<string>(allModuleDefs.flatMap(module => module.fields.map(field => field.anyType ? 'ANY' : field.defaultType)))
    return Object.fromEntries(Array.from(expectedTypes).map(expectedType => [
      expectedType,
      allAccounts
        .map(account => {
          const optionState = getAccountOptionStateForType(account, (expectedType === 'ANY' ? 'ASSET' : expectedType) as ModuleField['defaultType'], false, expectedType === 'ANY' ? true : undefined)
          return { ...account, disabled: optionState.disabled, optionState }
        })
        .sort((left, right) => Number(left.disabled) - Number(right.disabled) || left.code.localeCompare(right.code)),
    ])) as Record<string, AccountOption[]>
  }, [allAccounts, allModuleDefs])

  const matchesSearch = (mod: (typeof allModuleDefs)[number]) => {
    const q = mappingsSearch.trim().toLowerCase()
    if (!q) return true
    const haystack = `${mod.label} ${mod.description} ${mod.fields.map(f => f.label).join(' ')}`.toLowerCase()
    return haystack.includes(q)
  }

  const salesModuleDefs = allModuleDefs.filter(mod => SALES_MODULE_IDS.has(mod.id) && matchesSearch(mod))
  const orderedSalesModuleDefs = [...salesModuleDefs].sort((left, right) => {
    const order = (id: string) => id === 'invoice' ? 0 : id === 'cashSale' ? 1 : id === 'payment' ? 2 : 3
    return order(left.id) - order(right.id)
  })
  const otherModuleDefs = allModuleDefs.filter(mod => !SALES_MODULE_IDS.has(mod.id) && matchesSearch(mod))
  const groupedOtherModules = useMemo(() => {
    const enabledModules = (user?.managerMode && Array.isArray(user.managerEnabledModules)
      ? user.managerEnabledModules
      : user?.enabledModules || []).map(module => String(module).toUpperCase())
    const hrModuleEnabled = enabledModules.some(module => isEnterpriseModuleInFamily(module, 'HR'))
    const visibleGroups = ACCOUNTING_MODULE_GROUPS.filter(group => {
      if (group.id === 'hr') return hrModuleEnabled
      return true
    })
    const assigned = new Set<string>()
    const groups = visibleGroups.map(group => {
      const modules = otherModuleDefs.filter(mod => {
        const included = group.moduleIds.includes(mod.id) || (group.id === 'other' && !visibleGroups.some(item => item.moduleIds.includes(mod.id)))
        if (included) assigned.add(mod.id)
        return included
      })
      return { ...group, modules }
    }).filter(group => group.modules.length > 0)

    const unassigned = otherModuleDefs.filter(mod => !assigned.has(mod.id))
    if (unassigned.length > 0) {
      groups.push({ ...visibleGroups[visibleGroups.length - 1], modules: unassigned })
    }
    return groups
  }, [otherModuleDefs, user?.enabledModules, user?.managerEnabledModules, user?.managerMode])

  const modConfigStatus = (mod: (typeof allModuleDefs)[number], fields: ModuleField[] = mod.fields) => {
    const mapping = accountMappings[mod.id] || {}
    const total = fields.length
    const defined = fields.filter(f => {
      const code = getPrimaryMappingCode(mapping[f.key])
      if (!code && isAutomaticWhenEmpty(mod.id, f.key)) return true
      const account = accountsByCode.get(code)
      return Boolean(code && account)
        && (f.key !== 'ivaPayable' || isSalesVatPayableAccount(account!))
    }).length
    const pct = total === 0 ? 100 : Math.round((defined / total) * 100)
    return { total, defined, pct, complete: total > 0 && defined >= total }
  }

  const configuredPct = useMemo(() => {
    if (allModuleDefs.length === 0) return 0
    const totalFields = allModuleDefs.reduce((s, m) => s + m.fields.length, 0)
    const definedFields = allModuleDefs.reduce((s, m) => s + modConfigStatus(m).defined, 0)
    return totalFields === 0 ? 100 : Math.round((definedFields / totalFields) * 100)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allModuleDefs, accountMappings])

  const configuredCounts = useMemo(() => {
    const total = allModuleDefs.reduce((s, m) => s + m.fields.length, 0)
    const defined = allModuleDefs.reduce((s, m) => s + modConfigStatus(m).defined, 0)
    return { total, defined }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allModuleDefs, accountMappings])

  const renderConnectionModule = (mod: (typeof allModuleDefs)[number]) => {
    const modMapping = accountMappings[mod.id] || {}
    const listMod = connections?.modules?.find((m: any) => m.id === mod.id)
    const Icon = mod.icon
    const isPayroll = mod.id === 'payroll'

    const renderCard = (
      fields: ModuleField[],
      title: string,
      description: string,
      cardKey: string,
      CardIcon = Icon,
    ) => {
      const fieldKeys = new Set(fields.map(field => field.key))
      const cardListFields = listMod?.fields.filter((field: any) => fieldKeys.has(field.key)) || []
      const sectionId = `accounting-module-${mod.id}-${cardKey}`.replace(/[^a-zA-Z0-9_-]/g, '-')
      const isExpanded = expandedConnectionCards.has(sectionId)

      return (
        <Card key={cardKey} className="min-w-0 overflow-hidden border-border/50 bg-card shadow-sm transition-colors hover:border-primary/30">
          <CardHeader className="border-b border-border/40 p-4 sm:p-5">
            <div className="flex min-w-0 items-start gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-primary/15 bg-primary/10 text-primary" aria-hidden="true">
                <CardIcon className="size-5" />
              </span>
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                  <CardTitle className="min-w-0 text-sm font-black uppercase tracking-tight text-foreground sm:text-base">{title}</CardTitle>
                  <div className="flex shrink-0 items-center gap-2">
                    <ModuleStatusBadge status={modConfigStatus(mod, fields)} />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-8 shrink-0"
                      onClick={() => toggleConnectionCard(sectionId)}
                      aria-label={isExpanded ? `Contraer ${title}` : `Expandir ${title}`}
                      aria-expanded={isExpanded}
                      aria-controls={sectionId}
                    >
                      {isExpanded ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
                    </Button>
                  </div>
                </div>
                <p className="max-w-4xl text-xs leading-5 text-muted-foreground">{description}</p>
              </div>
            </div>
          </CardHeader>
          <CardContent
            id={sectionId}
            hidden={!isExpanded}
            style={isExpanded ? undefined : { display: 'none' }}
            className="space-y-4 p-4 sm:p-5"
          >
            <div className={cn(
              'grid min-w-0 grid-cols-1 gap-3 md:grid-cols-2',
              isPayroll && 'xl:grid-cols-4',
            )}>
              {fields.map(field => (
                <AccountMappingOptionsEditor
                  key={field.key}
                  codes={getMappingCodes(modMapping[field.key])}
                  field={field}
                  moduleId={mod.id}
                  accountsByCode={accountsByCode}
                  accountOptions={accountOptionsByType[field.anyType ? 'ANY' : field.defaultType] || []}
                  suggestions={suggestionsForField(mod.id, field.key)}
                  configuredValid={suggestionDetailsForField(mod.id, field.key)?.configuredValid}
                  configuredReason={suggestionDetailsForField(mod.id, field.key)?.configuredReason}
                  onChange={values => updateMapping(mod.id, field.key, values)}
                  {...pendingProps(mod.id, field.key, mod.isBuiltin)}
                />
              ))}
            </div>
            {cardListFields.length > 0 && (
              <div className="flex flex-wrap gap-x-3 gap-y-1 border-t border-border/10 pt-2">
                {cardListFields.map((field: any) => (
                  <span key={field.key} className="text-[9px] text-muted-foreground">
                    <span className={`mr-1 inline-block size-1.5 rounded-full ${field.status === 'ok' ? 'bg-emerald-500' : 'bg-red-500'}`} />
                    {field.label}: <span className="font-mono font-bold">{field.code}</span>
                    {field.reason && <span className="ml-1 text-red-500">({field.reason})</span>}
                  </span>
                ))}
              </div>
            )}
            {!mod.isBuiltin && (
              <div className="flex flex-wrap items-center gap-2 border-t border-border/10 pt-2">
                <Button variant="ghost" size="sm" onClick={() => addCustomField(mod.id)}>
                  <Plus className="mr-1 size-3" /> Agregar Campo
                </Button>
                {fields.map(field => (
                  <div key={field.key} className="flex items-center gap-1 rounded-lg bg-muted/10 px-2 py-1 text-[9px] text-muted-foreground">
                    <span className="font-medium">{field.label}</span>
                    <button
                      type="button"
                      aria-label={`Eliminar campo ${field.label}`}
                      onClick={() => removeCustomField(mod.id, field.key)}
                      className="hover:text-red-500"
                    >
                      <X className="size-2.5" />
                    </button>
                  </div>
                ))}
                <Button variant="ghost" size="sm" className="text-red-500 hover:text-red-600" onClick={() => removeCustomModule(mod.id)}>
                  <Trash2 className="mr-1 size-3" /> Eliminar conexión
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      )
    }

    if (mod.id === 'inventory') {
      const inventoryFields = mod.fields.filter(field => field.key === 'control')
      const serviceFields = mod.fields.filter(field => field.key === 'serviceCostDebit' || field.key === 'serviceCostCredit')
      return (
        <Fragment key={mod.id}>
          {renderCard(
            inventoryFields,
            'Inventario de Mercancías',
            'Cuenta control de inventario para organizar las cuentas operativas de las bodegas.',
            'inventory-control',
            Package,
          )}
          {renderCard(
            serviceFields,
            'Servicios',
            'Cuentas para reconocer el costo de los servicios vendidos; no representan stock ni una bodega.',
            'inventory-services',
            Sparkles,
          )}
        </Fragment>
      )
    }

    return renderCard(mod.fields, mod.label, mod.description, mod.id)
  }

  const renderSalesModuleCard = (mod: (typeof allModuleDefs)[number]) => {
    const modMapping = accountMappings[mod.id] || {}
    const Icon = mod.icon
    const label = mod.id === 'payment' ? 'Cobros de facturas' : mod.label
    const isExpanded = expandedSalesModules.has(mod.id)
    const contentId = `sales-account-mapping-${mod.id}-content`

    return (
      <Card key={mod.id} className="min-w-0 overflow-hidden border-border/50 bg-card shadow-sm transition-colors hover:border-primary/30">
        <CardHeader className="border-b border-border/40 p-4 sm:p-5">
          <div className="flex min-w-0 items-start gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-primary/15 bg-primary/10 text-primary" aria-hidden="true">
              <Icon className="size-5" />
            </span>
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                <CardTitle className="min-w-0 text-sm font-black uppercase tracking-tight text-foreground sm:text-base">{label}</CardTitle>
                <div className="flex shrink-0 items-center gap-2">
                  <ModuleStatusBadge status={modConfigStatus(mod)} />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-8 shrink-0"
                    onClick={() => toggleSalesModule(mod.id)}
                    aria-label={isExpanded ? `Contraer ${label}` : `Expandir ${label}`}
                    aria-expanded={isExpanded}
                    aria-controls={contentId}
                  >
                    {isExpanded ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
                  </Button>
                </div>
              </div>
              <p className="max-w-4xl text-xs leading-5 text-muted-foreground">{mod.description}</p>
            </div>
          </div>
        </CardHeader>
        <CardContent
          id={contentId}
          hidden={!isExpanded}
          style={isExpanded ? undefined : { display: 'none' }}
          className="grid min-w-0 grid-cols-1 gap-3 p-4 sm:gap-4 sm:p-5 md:grid-cols-2"
        >
          {mod.fields.map(field => {
            return (
              <AccountMappingOptionsEditor
                key={field.key}
                codes={getMappingCodes(modMapping[field.key])}
                field={field}
                moduleId={mod.id}
                accountsByCode={accountsByCode}
                accountOptions={accountOptionsByType[field.anyType ? 'ANY' : field.defaultType] || []}
                suggestions={suggestionsForField(mod.id, field.key)}
                configuredValid={suggestionDetailsForField(mod.id, field.key)?.configuredValid}
                configuredReason={suggestionDetailsForField(mod.id, field.key)?.configuredReason}
                onChange={values => updateMapping(mod.id, field.key, values)}
                {...pendingProps(mod.id, field.key, mod.isBuiltin)}
              />
            )
          })}
        </CardContent>
      </Card>
    )
  }

  const totalAccounts = useMemo(() => allAccounts.length, [allAccounts])
  const [accountPage, setAccountPage] = useState(1)
  const [accountPageSize, setAccountPageSize] = useState(50)
  const accountTotalPages = Math.max(1, Math.ceil(totalAccounts / accountPageSize))
  const currentAccountPage = Math.min(accountPage, accountTotalPages)
  const paginatedAccounts = useMemo(() => {
    const start = (currentAccountPage - 1) * accountPageSize
    return allAccounts.slice(start, start + accountPageSize)
  }, [allAccounts, currentAccountPage, accountPageSize])
  const accountRangeStart = totalAccounts === 0 ? 0 : (currentAccountPage - 1) * accountPageSize + 1
  const accountRangeEnd = Math.min(currentAccountPage * accountPageSize, totalAccounts)
  const visibleModuleIds = useMemo(() => new Set(allModuleDefs.map(module => module.id)), [allModuleDefs])
  const okCount = connections?.modules?.filter((m: any) => visibleModuleIds.has(m.id) && m.status === 'connected')?.length ?? 0
  const totalMods = allModuleDefs.length
  const openingAccountingPreview = openingBalancePreviewQuery.data
  const pendingOpeningCount = Number(openingAccountingPreview?.customers?.openingsToPost || 0)
    + Number(openingAccountingPreview?.suppliers?.openingsToPost || 0)
  const pendingOpeningPayments = Number(openingAccountingPreview?.customers?.paymentsToPost || 0)
    + Number(openingAccountingPreview?.suppliers?.paymentsToPost || 0)
  const openingEquityMissing = pendingOpeningCount > 0 && openingAccountingPreview?.openingEquityConfigured === false
  const openingCutoffDateMissing = Boolean(openingAccountingPreview?.cutoffDateRequired && !openingCutoffDate)
  const hasOpeningAccountingWork = pendingOpeningCount + pendingOpeningPayments > 0
  const formatOpeningAmount = (amount: number) => formatCurrencyAmount(
    amount,
    openingAccountingPreview?.baseCurrency || 'NIO',
  )

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="size-8 animate-spin text-muted-foreground/40" />
      </div>
    )
  }

  return (
    <div className="accounting-config-view min-w-0 w-full max-w-none space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="nh-module-title flex items-center gap-2">
            <Settings2 className="size-6 text-primary" />
            Configuración Contable
          </h1>
        </div>
        <div className="flex w-full flex-wrap gap-2 sm:w-auto">
          <Button variant="ghost" size="sm" onClick={loadConnections} disabled={connectionsLoading} aria-label="Probar conexiones contables">
            <RefreshCw className={`size-3.5 mr-1 ${connectionsLoading ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">Probar conexiones</span>
          </Button>
          <Button variant="outline" size="sm" onClick={() => setCostCentersOpen(true)}>Centros de costo</Button>
          <label className="flex items-center gap-2 rounded-xl border px-2 text-xs" title="Permite elegir cuentas de cualquier tipo, por ejemplo de resultados donde normalmente se piden de balance. Las agrupadoras siguen bloqueadas.">
            <Switch checked={anyAccountType} onCheckedChange={setAllowAnyAccountType} aria-label="Mostrar cuentas de todos los tipos" />
            Cuentas de todos los tipos
          </label>
          {canEditAccounting && <Button variant="outline" size="sm" onClick={handleSeedConfig} disabled={seeding}>
            {seeding ? <Loader2 className="size-3.5 animate-spin mr-1" /> : <RefreshCw className="size-3.5 mr-1" />}
            Restablecer
          </Button>}
          {canEditAccounting && <Button size="sm" onClick={handleSave} disabled={saving}>
            {saving ? <Loader2 className="size-3.5 animate-spin mr-1" /> : <Save className="size-3.5 mr-1" />}
            Guardar configuración general
          </Button>}
        </div>
      </div>

      {/* Summary */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Card>
          <CardContent className="p-4 flex items-center gap-3">
            <BookOpen className="size-5 text-primary shrink-0" />
            <div>
              <p className="text-2xl font-bold">{totalAccounts}</p>
              <p className="text-[10px] text-muted-foreground">Cuentas contables</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 flex items-center gap-3">
            <div className="size-5 rounded-full bg-emerald-500/20 flex items-center justify-center shrink-0">
              <CheckCircle2 className="size-3.5 text-emerald-500" />
            </div>
            <div>
              <p className="text-2xl font-bold">{okCount}/{totalMods}</p>
              <p className="text-[10px] text-muted-foreground">Conexiones activas</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 flex items-center gap-3">
            <DollarSign className="size-5 text-primary shrink-0" />
            <div>
              <p className="text-2xl font-bold">{autoGenEnabled ? 'ACTIVO' : 'INACTIVO'}</p>
              <p className="text-[10px] text-muted-foreground">Motor automático</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 flex items-center gap-3">
            <Link2 className="size-5 text-muted-foreground shrink-0" />
            <div>
              <p className="text-2xl font-bold">{allModuleDefs.length}</p>
              <p className="text-[10px] text-muted-foreground">Módulos configurados</p>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Parámetros Generales */}
      <Card>
        <CardHeader className="pb-3 px-5 pt-4">
          <div className="flex items-center gap-2">
            <Globe className="size-4 text-primary" />
            <CardTitle className="text-sm font-black uppercase tracking-tight">Parámetros Generales</CardTitle>
          </div>
        </CardHeader>
        <CardContent className="px-5 pb-4 space-y-4">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(300px,0.9fr)] md:items-start">
            <div className="space-y-2">
              <Label className="text-xs font-bold">Moneda por Defecto</Label>
              <Select value={defaultCurrency} onValueChange={setDefaultCurrency}>
                <SelectTrigger className="h-9">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CURRENCIES.map(c => (
                    <SelectItem key={c} value={c}>{c === 'NIO' ? 'Córdobas (NIO)' : 'Dólares (USD)'}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-[9px] text-muted-foreground">Moneda base para los asientos contables</p>
            </div>
            <div className="space-y-2">
              <Label className="text-xs font-bold">Tasa de IVA (%)</Label>
              <Input
                type="number"
                value={taxRate}
                onChange={e => setTaxRate(Number(e.target.value) || 0)}
                className="h-9"
              />
              <p className="text-[9px] text-muted-foreground">Nicaragua: 15%</p>
            </div>
            <div className="inline-flex min-w-0 max-w-full flex-wrap items-center gap-2 rounded-xl border border-primary/20 bg-primary/[0.04] px-3 py-2 md:mt-6 md:w-full">
              <BookOpen className="size-4 shrink-0 text-primary" />
              <div className="min-w-0">
                <p className="text-[10px] font-black uppercase tracking-tight">Asientos automáticos</p>
                <p className="text-[9px] leading-relaxed text-muted-foreground">Conecta los módulos con el Libro Diario, el Libro Mayor y el Plan de Cuentas.</p>
              </div>
              <span className="text-[9px] font-bold uppercase text-muted-foreground">{autoGenEnabled ? 'Activo' : 'Inactivo'}</span>
              <Switch
                checked={autoGenEnabled}
                onCheckedChange={setAutoGenEnabled}
                aria-label="Activar asientos contables automáticos"
                className="scale-90"
              />
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    className="inline-flex size-6 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                    aria-label="Información sobre los asientos automáticos"
                  >
                    <Info className="size-3.5" />
                  </button>
                </TooltipTrigger>
                <TooltipContent side="top" className="max-w-xs text-[10px] leading-relaxed">
                  Los procesos que cumplan su condición contable generan asientos con las cuentas configuradas en cada módulo. Los movimientos alimentan el Libro Diario y el Libro Mayor, y después se reflejan en los reportes contables.
                </TooltipContent>
              </Tooltip>
            </div>
          </div>
        </CardContent>
      </Card>

      <ConfiguracionConciliacionCard />

      {canReadAccountingJournals && <Card className="border-primary/25 bg-gradient-to-br from-card via-card to-primary/[0.04] shadow-sm">
        <CardHeader className="border-b border-border/30 px-5 pb-4 pt-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex min-w-0 items-start gap-3">
              <div className="rounded-xl bg-primary/10 p-2.5 text-primary"><BookOpen className="size-5" /></div>
              <div className="min-w-0">
                <CardTitle className="text-sm font-black uppercase tracking-tight">Regularización de saldos iniciales y abonos</CardTitle>
                <p className="mt-1 max-w-4xl text-xs leading-relaxed text-muted-foreground">Revisa los saldos pendientes y abonos generales que todavía no tienen asiento. La vista previa excluye registros ya contabilizados.</p>
              </div>
            </div>
            <Button type="button" variant="outline" size="sm" onClick={() => void openingBalancePreviewQuery.refetch()} disabled={openingBalancePreviewQuery.isFetching}>
              <RefreshCw className={`mr-2 size-3.5 ${openingBalancePreviewQuery.isFetching ? 'animate-spin' : ''}`} />Actualizar vista previa
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-4 p-5">
          {openingBalancePreviewQuery.error && <p role="alert" className="rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-xs text-destructive">{openingBalancePreviewQuery.error.message || 'No se pudo cargar la vista previa.'}</p>}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {[
              { label: 'Aperturas de clientes', count: openingAccountingPreview?.customers?.openingsToPost, amount: openingAccountingPreview?.customers?.openingAmountBase },
              { label: 'Abonos de clientes', count: openingAccountingPreview?.customers?.paymentsToPost, amount: openingAccountingPreview?.customers?.paymentAmountBase },
              { label: 'Aperturas de proveedores', count: openingAccountingPreview?.suppliers?.openingsToPost, amount: openingAccountingPreview?.suppliers?.openingAmountBase },
              { label: 'Abonos de proveedores', count: openingAccountingPreview?.suppliers?.paymentsToPost, amount: openingAccountingPreview?.suppliers?.paymentAmountBase },
            ].map(metric => <div key={metric.label} className="min-w-0 rounded-xl border border-border/50 bg-background/60 p-3">
              <p className="text-[10px] font-black uppercase tracking-wider text-muted-foreground">{metric.label}</p>
              <p className="mt-1 text-xl font-black text-foreground">{Number(metric.count || 0)}</p>
              <p className="text-xs text-muted-foreground">{formatOpeningAmount(Number(metric.amount || 0))}</p>
            </div>)}
          </div>
          {openingAccountingPreview?.cutoffDateRequired && <label className="block max-w-xs space-y-1 text-xs font-bold text-foreground">
            <span>Fecha de corte para aperturas sin fecha *</span>
            <Input type="date" value={openingCutoffDate} onChange={event => setOpeningCutoffDate(event.target.value)} className="h-9 rounded-lg" />
          </label>}
          {openingAccountingPreview?.autoGenerationEnabled === false && <p className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 text-xs text-amber-700 dark:text-amber-300">La generación automática de asientos está desactivada. Actívala para contabilizar estas aperturas y abonos.</p>}
          {openingEquityMissing && <p role="alert" className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 text-xs text-amber-700 dark:text-amber-300">Configura una cuenta patrimonial de detalle en “Saldos de apertura” antes de contabilizar aperturas.</p>}
          {openingBalancePreviewQuery.data && !hasOpeningAccountingWork && <p className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-3 text-xs text-emerald-700 dark:text-emerald-300">No hay aperturas ni abonos generales pendientes de contabilizar.</p>}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/40 pt-4">
            <p className="max-w-3xl text-xs text-muted-foreground">La regularización es idempotente: los asientos existentes se conservan y no se duplican.</p>
            {canCreateAccountingJournals && <Button type="button" onClick={() => setOpeningPostConfirmOpen(true)} disabled={openingBalancePreviewQuery.isLoading || !hasOpeningAccountingWork || openingAccountingPreview?.autoGenerationEnabled === false || openingEquityMissing || openingCutoffDateMissing}>
              <CheckCircle2 className="mr-2 size-4" />Revisar y contabilizar pendientes
            </Button>}
          </div>
        </CardContent>
        <Dialog open={openingPostConfirmOpen} onOpenChange={setOpeningPostConfirmOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Confirmar regularización contable</DialogTitle>
              <DialogDescription>Se crearán asientos para los saldos y abonos que siguen pendientes. Los registros con asiento existente se omiten.</DialogDescription>
            </DialogHeader>
            <div className="space-y-2 rounded-xl border bg-muted/20 p-3 text-xs">
              <p>Clientes: {Number(openingAccountingPreview?.customers?.openingsToPost || 0)} aperturas · {formatOpeningAmount(Number(openingAccountingPreview?.customers?.openingAmountBase || 0))}; {Number(openingAccountingPreview?.customers?.paymentsToPost || 0)} abonos · {formatOpeningAmount(Number(openingAccountingPreview?.customers?.paymentAmountBase || 0))}.</p>
              <p>Proveedores: {Number(openingAccountingPreview?.suppliers?.openingsToPost || 0)} aperturas · {formatOpeningAmount(Number(openingAccountingPreview?.suppliers?.openingAmountBase || 0))}; {Number(openingAccountingPreview?.suppliers?.paymentsToPost || 0)} abonos · {formatOpeningAmount(Number(openingAccountingPreview?.suppliers?.paymentAmountBase || 0))}.</p>
              <p>Fecha de corte aplicada solo a aperturas sin fecha: <strong>{openingCutoffDate || 'Sin fecha'}</strong>.</p>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpeningPostConfirmOpen(false)} disabled={postingOpeningBalances}>Cancelar</Button>
              <Button type="button" onClick={() => void postOpeningBalanceAccounting()} disabled={postingOpeningBalances}>
                {postingOpeningBalances && <Loader2 className="mr-2 size-4 animate-spin" />}
                Contabilizar pendientes
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </Card>}

      {/* Configuración de cuentas para asientos contables */}
      <Card id="configuracion-cuentas-asientos" className="border-primary/25 bg-gradient-to-br from-card via-card to-primary/[0.04] shadow-sm">
        <CardHeader className="border-b border-border/30 px-5 pb-4 pt-5">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
            <button
              type="button"
              onClick={() => setAccountMappingsExpanded(value => !value)}
              className="flex min-w-0 items-start gap-3 text-left"
              aria-expanded={accountMappingsExpanded}
              aria-controls="configuracion-cuentas-asientos-content"
            >
              <div className="rounded-xl bg-primary/10 p-2.5 text-primary"><BookOpen className="size-5" /></div>
              <div className="min-w-0">
                <CardTitle className="text-sm font-black uppercase tracking-tight">Configuración de cuentas para asientos contables por módulos y vistas</CardTitle>
                <p className="mt-1 max-w-4xl text-xs leading-relaxed text-muted-foreground">
                  Define las cuentas Debe y Haber que alimentan el Libro Diario, el Libro Mayor y los reportes contables del ERP. Cada selección se guarda automáticamente; los módulos que no utilices pueden permanecer sin configurar.
                </p>
              </div>
            </button>
            <div className="flex items-center gap-2 self-end lg:self-start">
              <Badge className="w-fit shrink-0 border-primary/20 bg-primary/10 text-[9px] font-black uppercase tracking-widest text-primary">
                {allModuleDefs.length} módulos
              </Badge>
              <Badge className="w-fit shrink-0 border-amber-500/30 bg-amber-500/10 text-[9px] font-black uppercase tracking-widest text-amber-700 dark:text-amber-300">
                {formatQuantityNumber(configuredCounts.defined)} de {formatQuantityNumber(configuredCounts.total)} campos configurados
              </Badge>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-8 shrink-0"
                onClick={() => setAccountMappingsExpanded(value => !value)}
                aria-label={accountMappingsExpanded ? 'Contraer configuración de cuentas' : 'Expandir configuración de cuentas'}
                aria-expanded={accountMappingsExpanded}
                aria-controls="configuracion-cuentas-asientos-content"
              >
                {accountMappingsExpanded ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
              </Button>
            </div>
          </div>
        </CardHeader>
        {accountMappingsExpanded && <CardContent id="configuracion-cuentas-asientos-content" className="space-y-5 p-5">
          <div className="space-y-3 rounded-2xl border border-primary/20 bg-primary/[0.04] p-4">
            <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="size-4 text-primary shrink-0" />
                  <p className="text-xs font-black uppercase tracking-tight text-foreground">Completitud de la configuración</p>
                  <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[9px] font-black text-primary">
                    {formatQuantityNumber(configuredCounts.defined)} de {formatQuantityNumber(configuredCounts.total)} campos configurados
                  </span>
                </div>
                <div className="mt-2 flex items-center gap-3">
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
                    <motion.div
                      className="h-full rounded-full bg-gradient-to-r from-primary to-primary/60"
                      initial={{ width: 0 }}
                      animate={{ width: `${configuredPct}%` }}
                      transition={{ duration: 0.6, ease: 'easeOut' }}
                    />
                  </div>
                  <span className="text-[10px] font-black text-muted-foreground">{configuredPct}%</span>
                </div>
                <p className="mt-1.5 text-[10px] leading-relaxed text-muted-foreground">
                  Cada proceso del ERP combina cuentas para funciones distintas, como ingresos, IVA, caja e inventario. Configurá las cuentas disponibles en cada campo; si hay varias, podrás elegir cuál usar al generar el asiento. Filtrá por subtipo para encontrarlas más rápido. Cada cambio se guarda automáticamente.
                </p>
              </div>
              <div className="flex w-full shrink-0 flex-col gap-2 sm:flex-row md:w-72 md:flex-col xl:w-auto xl:flex-row">
                <div className="relative min-w-0 flex-1">
                  <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={mappingsSearch}
                    onChange={(e) => setMappingsSearch(e.target.value)}
                    placeholder="Buscar módulo o proceso (ej: venta, nómina, caja)..."
                    className="h-10 rounded-xl pl-9 text-xs"
                  />
                </div>
                {canEditAccounting && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-10 max-w-full shrink-0 whitespace-normal rounded-xl px-3 text-[10px] font-bold leading-tight"
                    onClick={openQuickSetup}
                    disabled={accountsQuery.isLoading || accountsQuery.isFetching || suggestedAccountsQuery.isFetching || allAccounts.length === 0}
                    title={allAccounts.length === 0 ? 'Carga primero un plan de cuentas con cuentas activas' : 'Revisar asociaciones recomendadas para módulos contables estándar'}
                  >
                    {accountsQuery.isFetching || suggestedAccountsQuery.isFetching
                      ? <Loader2 className="size-3.5 animate-spin" />
                      : <Sparkles className="size-3.5" />}
                    Configuración rápida por asociación
                  </Button>
                )}
              </div>
            </div>
          </div>
          {mappingsSearch.trim() && salesModuleDefs.length + otherModuleDefs.length === 0 && (
            <p className="rounded-xl border border-border/40 bg-muted/20 px-4 py-3 text-center text-xs italic text-muted-foreground">
              Sin módulos que coincidan con "{mappingsSearch}". Probá con otra palabra (ej: venta, compra, inventario, caja, banco, nómina).
            </p>
          )}
          {/* Cuentas contables de Ventas */}
      <Card id="ventas-cuentas-contables" className="border-primary/25 bg-gradient-to-br from-card via-card to-primary/[0.04] shadow-sm">
        <CardHeader className="border-b border-border/30 px-5 pb-4 pt-5">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
            <button
              type="button"
              onClick={toggleSalesSections}
              className="flex min-w-0 items-start gap-3 text-left"
              aria-expanded={salesExpanded}
              aria-controls="ventas-cuentas-contables-content"
            >
              <div className="rounded-xl bg-primary/10 p-2.5 text-primary"><Receipt className="size-5" /></div>
              <div className="min-w-0">
                <CardTitle className="text-sm font-black uppercase tracking-tight">Cuentas contables de Ventas</CardTitle>
                <p className="mt-1 max-w-3xl text-xs leading-relaxed text-muted-foreground">
                  Configura las cuentas de facturas, cobros por forma de pago, devoluciones, notas de crédito y caja.
                </p>
              </div>
            </button>
            <div className="flex items-center gap-2 self-end lg:self-start">
              <Badge className="w-fit shrink-0 border-primary/20 bg-primary/10 text-[9px] font-black uppercase tracking-widest text-primary">
                {salesModuleDefs.length} {salesModuleDefs.length === 1 ? 'módulo' : 'módulos'}
              </Badge>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-8 shrink-0"
                onClick={toggleSalesSections}
                aria-label={salesExpanded ? 'Contraer cuentas de ventas' : 'Expandir cuentas de ventas'}
                aria-expanded={salesExpanded}
                aria-controls="ventas-cuentas-contables-content"
              >
                {salesExpanded ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
              </Button>
            </div>
          </div>
        </CardHeader>
        {salesExpanded && <CardContent id="ventas-cuentas-contables-content" className="grid min-w-0 grid-cols-1 gap-4 p-4 sm:p-5">
          {orderedSalesModuleDefs.map(renderSalesModuleCard)}
        </CardContent>}
      </Card>

      {/* Otros módulos contables */}
      <div className="space-y-5">
        {groupedOtherModules.map(group => {
          const GroupIcon = group.icon
          const isExpanded = expandedGroups.has(group.id)
          return (
            <Card key={group.id} className="border-primary/20 bg-gradient-to-br from-card via-card to-primary/[0.025] shadow-sm">
              <CardHeader className="border-b border-border/30 px-5 pb-4 pt-5">
                <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                  <button
                    type="button"
                    onClick={() => toggleGroup(group.id)}
                    className="flex min-w-0 items-start gap-3 text-left"
                    aria-expanded={isExpanded}
                    aria-controls={`${group.id}-cuentas-contables-content`}
                  >
                    <div className="rounded-xl bg-primary/10 p-2.5 text-primary"><GroupIcon className="size-5" /></div>
                    <div className="min-w-0">
                      <CardTitle className="text-sm font-black uppercase tracking-tight">{group.label}</CardTitle>
                      <p className="mt-1 max-w-3xl text-xs leading-relaxed text-muted-foreground">{group.description}</p>
                    </div>
                  </button>
                  <div className="flex items-center gap-2 self-end lg:self-start">
                    <Badge className="w-fit shrink-0 border-primary/20 bg-primary/10 text-[9px] font-black uppercase tracking-widest text-primary">
                      {group.modules.length} {group.modules.length === 1 ? 'módulo' : 'módulos'}
                    </Badge>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-8 shrink-0"
                      onClick={() => toggleGroup(group.id)}
                      aria-label={isExpanded ? `Contraer ${group.label}` : `Expandir ${group.label}`}
                      aria-expanded={isExpanded}
                      aria-controls={`${group.id}-cuentas-contables-content`}
                    >
                      {isExpanded ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
                    </Button>
                  </div>
                </div>
              </CardHeader>
              {isExpanded && (
                <CardContent id={`${group.id}-cuentas-contables-content`} className="grid min-w-0 grid-cols-1 gap-4 p-4 sm:p-5">
                  {group.modules.map(renderConnectionModule)}
                </CardContent>
              )}
            </Card>
          )
        })}
      </div>
        </CardContent>}
      </Card>

      {/* Actividad por Módulo (trazabilidad de conexiones) */}
      <Card id="actividad-modulos" className="min-w-0 border-primary/25 bg-gradient-to-br from-card via-card to-primary/[0.04] shadow-sm">
        <CardHeader className="border-b border-border/30 px-5 pb-4 pt-5">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
            <button
              type="button"
              onClick={() => setActivityExpanded(value => !value)}
              className="flex min-w-0 items-start gap-3 text-left"
              aria-expanded={activityExpanded}
              aria-controls="actividad-modulos-content"
            >
              <div className="rounded-xl bg-primary/10 p-2.5 text-primary"><GitBranch className="size-5" /></div>
              <div className="min-w-0">
                <CardTitle className="text-sm font-black uppercase tracking-tight">Actividad por Módulo</CardTitle>
                <p className="mt-1 max-w-4xl text-xs leading-relaxed text-muted-foreground">
                  Conexiones reales entre los módulos y la contabilidad: cada documento origen (cierre de caja, factura pagada, nómina...) genera su asiento automático con las cuentas configuradas arriba. Expande una fila para ver el flujo completo y las cuentas usadas.
                </p>
              </div>
            </button>
            <div className="flex items-center gap-2 self-end lg:self-start">
              <Badge className="w-fit shrink-0 border-primary/20 bg-primary/10 text-[9px] font-black uppercase tracking-widest text-primary">
                Conexiones en vivo
              </Badge>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-8 shrink-0"
                onClick={() => setActivityExpanded(value => !value)}
                aria-label={activityExpanded ? 'Contraer actividad por módulo' : 'Expandir actividad por módulo'}
                aria-expanded={activityExpanded}
                aria-controls="actividad-modulos-content"
              >
                {activityExpanded ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
              </Button>
            </div>
          </div>
        </CardHeader>
        {activityExpanded && (
          <CardContent id="actividad-modulos-content" className="p-5">
            <ActividadModulosView />
          </CardContent>
        )}
      </Card>

      <IntegrityCheckPanel />

      {/* Catálogo por Defecto */}
      <Card className="min-w-0">
        <CardHeader className="pb-3 px-5 pt-4">
          <div className="flex items-center gap-2">
            <Building2 className="size-4 text-primary" />
            <CardTitle className="text-sm font-black uppercase tracking-tight">Catálogo de Cuentas por Defecto</CardTitle>
          </div>
        </CardHeader>
        <CardContent className="px-5 pb-4">
          <p className="text-xs text-muted-foreground mb-4">
            Importa un catálogo completo de cuentas contables según la industria. Usa <strong>Vista Previa</strong> para ver las cuentas antes de importar.
          </p>
          <div className="flex items-center gap-3 flex-wrap">
            <Select value={industry} onValueChange={v => { setIndustry(v); setShowPreviewCatalog(false) }}>
              <SelectTrigger className="h-9 w-full sm:w-64">
                <SelectValue placeholder="Seleccionar industria..." />
              </SelectTrigger>
              <SelectContent>
                {INDUSTRIES.map(ind => (
                  <SelectItem key={ind.value} value={ind.value}>{ind.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button variant="outline" size="sm" onClick={() => handlePreviewCatalog(industry)} disabled={!industry}>
              <Eye className="size-3.5 mr-1" />
              Vista Previa
            </Button>
            {canImportAccounting && <Button onClick={handleImportCatalog} disabled={!industry} size="sm">
              <Upload className="size-3.5 mr-1" />
              Importar Catálogo
            </Button>}
          </div>
          {showPreviewCatalog && previewAccounts.length > 0 && (
            <div className="mt-4 rounded-xl border border-border/40 overflow-hidden">
              <div className="bg-muted/20 px-4 py-2 flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">
                  Vista previa — {previewAccounts.length} cuentas
                </span>
                <button onClick={() => setShowPreviewCatalog(false)} className="text-muted-foreground hover:text-foreground">
                  <X className="size-3.5" />
                </button>
              </div>
              <div data-accounting-layout="table" className="relative hidden max-h-60 overflow-auto sm:block">
                <HorizontalTableScroller className="w-full min-w-0 rounded-none border-0 bg-transparent shadow-none" label="Desplazamiento horizontal · columna por columna">
                <Table bare responsiveCards={false} copyableCells={false} className="w-full min-w-[560px] text-[11px]">
                  <thead className="sticky top-0 z-10 bg-card/95 backdrop-blur">
                    <tr className="border-b border-border/20">
                      <th className="text-left px-3 py-1.5 font-bold text-muted-foreground">Código</th>
                      <th className="text-left px-3 py-1.5 font-bold text-muted-foreground">Nombre</th>
                      <th className="text-left px-3 py-1.5 font-bold text-muted-foreground">Tipo</th>
                    </tr>
                  </thead>
                  <tbody>
                    {previewAccounts.map((acc, i) => (
                      <tr key={i} className="border-b border-border/10 hover:bg-muted/10">
                        <td className="px-3 py-1 font-mono">{acc.code}</td>
                        <td className="px-3 py-1">{acc.name}</td>
                        <td className="px-3 py-1">
                          <Badge variant="outline" className="text-[9px]">
                            {acc.type === 'ASSET' ? 'Activo' : acc.type === 'LIABILITY' ? 'Pasivo' : acc.type === 'EQUITY' ? 'Patrimonio' : acc.type === 'INCOME' ? 'Ingreso' : 'Gasto'}
                          </Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
                </HorizontalTableScroller>
              </div>
              <div data-accounting-layout="cards" className="space-y-2 p-2 sm:hidden">
                {previewAccounts.map((acc, i) => (
                  <div key={i} className="rounded-lg border border-border/50 bg-card/60 p-2.5">
                    <div className="flex min-w-0 items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-mono text-[10px] text-muted-foreground">{acc.code}</p>
                        <p className="truncate text-xs font-bold" title={acc.name}>{acc.name}</p>
                      </div>
                      <Badge variant="outline" className="shrink-0 text-[9px]">
                        {acc.type === 'ASSET' ? 'Activo' : acc.type === 'LIABILITY' ? 'Pasivo' : acc.type === 'EQUITY' ? 'Patrimonio' : acc.type === 'INCOME' ? 'Ingreso' : 'Gasto'}
                      </Badge>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Tipo detallados de Cuentas */}
      <Card className="min-w-0">
        <CardHeader className="pb-3 px-5 pt-4">
          <div className="flex items-center gap-2">
            <BookOpen className="size-4 text-primary" />
            <CardTitle className="text-sm font-black uppercase tracking-tight">Tipos detallados de cuentas</CardTitle>
          </div>
        </CardHeader>
        <CardContent className="px-5 pb-4 space-y-4">
          <p className="text-xs text-muted-foreground">
            Clasificación financiera de cada cuenta. El catálogo incluye las obligaciones, provisiones, nómina, formación y beneficios que utiliza Recursos Humanos.
          </p>
          <div className="flex flex-wrap gap-2" aria-label="Resumen de tipos de detalle">
            <Badge variant="outline" className="gap-1.5 px-2.5 py-1 text-[10px]">
              <span className="size-1.5 rounded-full bg-sky-500" />
              Balance General · {allAccounts.filter(acc => acc.detailType === 'BALANCE_SHEET').length}
            </Badge>
            <Badge variant="outline" className="gap-1.5 px-2.5 py-1 text-[10px]">
              <span className="size-1.5 rounded-full bg-emerald-500" />
              Estado de Resultados · {allAccounts.filter(acc => acc.detailType === 'INCOME_STATEMENT').length}
            </Badge>
            <Badge variant="outline" className="gap-1.5 border-primary/30 bg-primary/5 px-2.5 py-1 text-[10px] text-primary">
              <Users className="size-3" />
              RRHH incluido · {allAccounts.filter(acc => HR_ACCOUNT_CODES.has(acc.code)).length} cuentas
            </Badge>
          </div>
          <div className="rounded-xl border border-border/30">
            <div data-accounting-layout="table" className="relative hidden max-h-[28rem] overflow-auto sm:block">
            <HorizontalTableScroller className="w-full min-w-0 rounded-none border-0 bg-transparent shadow-none" label="Desplazamiento horizontal · columna por columna">
            <Table bare responsiveCards={false} copyableCells={false} className="w-full min-w-[680px] text-[11px]">
              <thead className="sticky top-0 z-10 bg-card/95 backdrop-blur">
                <tr className="border-b border-border/20">
                  <th className="text-left px-3 py-2 font-bold text-muted-foreground">Subtipo de cuenta</th>
                  <th className="text-left px-3 py-2 font-bold text-muted-foreground">Nombre</th>
                  <th className="text-left px-3 py-2 font-bold text-muted-foreground">Tipo detalle</th>
                  <th className="text-center px-3 py-2 font-bold text-muted-foreground">Activo</th>
                </tr>
              </thead>
              <tbody>
                {allAccounts.length === 0 ? (
                  <tr><td colSpan={4} className="text-center py-8 text-muted-foreground text-xs">No hay cuentas contables</td></tr>
                ) : paginatedAccounts.map(acc => (
                  <tr key={acc.id} className="border-b border-border/10 hover:bg-muted/10">
                    <td className="px-3 py-1.5">
                      <Badge variant="outline" className="text-[9px]">
                        {acc.subtype === 'MAIN_GROUP' ? 'Grupo principal' : acc.subtype === 'GROUP' ? 'Grupo' : acc.subtype === 'DETAIL_ACCOUNT' ? 'Cuenta de detalle' : 'Subcuenta'}
                      </Badge>
                    </td>
                    <td className="px-3 py-1.5 font-medium">{acc.code} - {acc.name}</td>
                    <td className="px-3 py-1.5">
                      <Badge variant="outline" className="text-[9px]">
                        {acc.detailType === 'BALANCE_SHEET' ? 'Balance General' : 'Estado de Resultados'}
                      </Badge>
                    </td>
                    <td className="px-3 py-1.5 text-center">
                      <Badge variant={acc.isActive !== false ? 'default' : 'secondary'} className="text-[9px]">
                        {acc.isActive !== false ? 'Sí' : 'No'}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </Table>
            </HorizontalTableScroller>
            </div>
            <div data-accounting-layout="cards" className="space-y-2 p-2 sm:hidden">
              {allAccounts.length === 0 ? (
                <p className="py-8 text-center text-xs text-muted-foreground">No hay cuentas contables</p>
              ) : paginatedAccounts.map(acc => (
                <div key={acc.id} className="rounded-lg border border-border/50 bg-card/60 p-2.5">
                  <div className="flex min-w-0 items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold" title={`${acc.code} - ${acc.name}`}>{acc.code} - {acc.name}</p>
                      <p className="mt-1 text-[10px] text-muted-foreground">{acc.subtype === 'MAIN_GROUP' ? 'Grupo principal' : acc.subtype === 'GROUP' ? 'Grupo' : acc.subtype === 'DETAIL_ACCOUNT' ? 'Cuenta de detalle' : 'Subcuenta'}</p>
                    </div>
                    <Badge variant={acc.isActive !== false ? 'default' : 'secondary'} className="shrink-0 text-[9px]">{acc.isActive !== false ? 'Activo' : 'Inactivo'}</Badge>
                  </div>
                  <div className="mt-2 flex items-center justify-between border-t border-border/50 pt-2 text-[10px]">
                    <span className="text-muted-foreground">Tipo detalle</span>
                    <Badge variant="outline" className="text-[9px]">{acc.detailType === 'BALANCE_SHEET' ? 'Balance General' : 'Estado de Resultados'}</Badge>
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div className="mt-3 flex flex-col items-stretch justify-between gap-3 border-t border-border/40 pt-3 text-xs text-muted-foreground sm:flex-row sm:items-center" data-tour="account-detail-pagination">
            <div className="flex items-center gap-2">
              <span>Mostrar</span>
              <select
                value={accountPageSize}
                onChange={event => {
                  setAccountPageSize(Number(event.target.value))
                  setAccountPage(1)
                }}
                className="h-8 rounded-lg border border-border/50 bg-background px-2 font-bold text-foreground outline-none"
                aria-label="Registros por página"
              >
                {[50, 100, 200].map(size => <option key={size} value={size}>{size}</option>)}
              </select>
              <span>por página</span>
              <span className="ml-2 rounded-lg border border-border/40 px-2 py-1">
                {totalAccounts === 0 ? 0 : `${accountRangeStart}-${accountRangeEnd}`} de {totalAccounts}
              </span>
            </div>
            <div className="flex items-center justify-between gap-1 sm:justify-end">
              <button
                type="button"
                className="rounded-lg border border-border/50 p-2 disabled:opacity-30"
                onClick={() => setAccountPage(1)}
                disabled={currentAccountPage <= 1}
                aria-label="Primera página"
              >
                <ChevronsLeft className="size-4" />
              </button>
              <button
                type="button"
                className="rounded-lg border border-border/50 p-2 disabled:opacity-30"
                onClick={() => setAccountPage(page => Math.max(1, page - 1))}
                disabled={currentAccountPage <= 1}
                aria-label="Página anterior"
              >
                <ChevronLeft className="size-4" />
              </button>
              <span className="min-w-24 text-center font-bold text-foreground">Pág. {currentAccountPage} / {accountTotalPages}</span>
              <button
                type="button"
                className="rounded-lg border border-border/50 p-2 disabled:opacity-30"
                onClick={() => setAccountPage(page => Math.min(accountTotalPages, page + 1))}
                disabled={currentAccountPage >= accountTotalPages}
                aria-label="Página siguiente"
              >
                <ChevronRight className="size-4" />
              </button>
              <button
                type="button"
                className="rounded-lg border border-border/50 p-2 disabled:opacity-30"
                onClick={() => setAccountPage(accountTotalPages)}
                disabled={currentAccountPage >= accountTotalPages}
                aria-label="Última página"
              >
                <ChevronsRight className="size-4" />
              </button>
            </div>
          </div>
        </CardContent>
      </Card>

      {quickSetupOpen && (
        <AccountMappingQuickSetupDialog
          open={true}
          onOpenChange={setQuickSetupOpen}
          modules={standardModuleDefs}
          accountMappings={accountMappings}
          accountsByCode={accountsByCode}
          suggestions={suggestedAccountsQuery.data?.mappings}
          loading={accountsQuery.isFetching || suggestedAccountsQuery.isFetching}
          error={accountsQuery.error?.message || suggestedAccountsQuery.error?.message}
          saving={saving}
          onApply={applyQuickSetupPatches}
        />
      )}

      <BankAccountsView />

      <TaxCatalogView />

      {/* Import / Export CSV */}
      <Card>
        <CardHeader className="pb-3 px-5 pt-4">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="size-4 text-primary" />
            <CardTitle className="text-sm font-black uppercase tracking-tight">Importar / Exportar CSV</CardTitle>
          </div>
        </CardHeader>
        <CardContent className="px-5 pb-4 space-y-4">
          <p className="text-xs text-muted-foreground">
            Formato CSV esperado para importar cuentas (UTF-8). Columnas: {CHART_ACCOUNT_CSV_HEADERS.join(', ')}.
            Los campos <code>permite_manual</code> y <code>activa</code> usan 1/0.
          </p>
          <div className="bg-muted/20 rounded-xl p-3 font-mono text-[10px] overflow-x-auto">
            <pre className="text-muted-foreground whitespace-pre">{csvRowsToText(templateRows())}</pre>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {canExportAccounting && <Button variant="outline" size="sm" onClick={handleExportAccounts}>
              <FileDown className="size-3.5 mr-1" /> Exportar Cuentas
            </Button>}
            {canExportAccounting && <Button variant="outline" size="sm" onClick={handleDownloadTemplate}>
              <FileSpreadsheet className="size-3.5 mr-1" /> Descargar Plantilla
            </Button>}
          </div>
        </CardContent>
      </Card>
      <SalesLineIncomeSettings canEdit={canEditAccounting} />
      <CostCentersDialog open={costCentersOpen} onOpenChange={setCostCentersOpen} canEdit={canEditAccounting} />
    </div>
  )
}
