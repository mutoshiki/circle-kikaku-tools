import { createContext, useContext, useRef, useState } from 'react';
import { AccordionItem, Button } from '@carbon/react';
import { getPaymentSourcePresentation } from './presentation.js';

const money = value => {
  const rounded = Math.round(Number(value) || 0);
  return `${rounded < 0 ? '−' : ''}¥${Math.abs(rounded).toLocaleString('ja-JP')}`;
};

const PaymentRowContext = createContext(null);

function PaymentRowToggle(props) {
  const row = useContext(PaymentRowContext);
  const { children, className, disabled, type, onClick, ['aria-expanded']: expanded, ['aria-controls']: controls } = props;
  return <div className={`settlement-car-header${row.compactAmount ? ' settlement-car-summary--single-amount' : ''}${row.hasWideAmount ? ' settlement-car-summary--wide-amounts' : ''}`}>
    <h3 className="settlement-car-heading">
      <button ref={row.toggleRef} className={`${className} settlement-car-toggle`} disabled={disabled} type={type} onClick={onClick} aria-expanded={expanded} aria-controls={controls} aria-label={`${row.carLabel}、${row.totalAmount < 0 ? "受け取る額" : "支払総額"} ${row.showUnentered ? '費用未入力' : money(Math.abs(row.totalAmount))}、支払い内訳を${expanded ? '閉じる' : '開く'}`} aria-describedby={row.describedBy}>
        <span className="settlement-car-summary">
          <span className="settlement-car-topline">
            {row.name}
            <span id={row.totalId} className="settlement-car-total"><strong>{row.showUnentered ? '費用未入力' : money(Math.abs(row.totalAmount))}</strong>{!row.showUnentered && row.totalAmount < 0 && <small>運転手から受け取る額</small>}</span>
          </span>
        </span>
        {children}
      </button>
    </h3>
    {row.sourceRows.length > 0 && <div className="settlement-car-amounts" aria-label={`${row.carLabel}の財源`}>
      {row.sourceRows.map(({ id, label, value }) => <span id={id === 'club' ? row.clubId : row.splitId} className="settlement-car-amount-category" key={id}><span className="settlement-car-amount-label">{label}</span>{value && <span className="settlement-car-amount-value">{value}</span>}</span>)}
    </div>}
    {row.expenseMessage && <p id={row.expenseStatusId} className="settlement-car-expense-status" role="status">{row.expenseMessage}</p>}
    {row.transferUI || <div className="settlement-car-payment-status" data-paid={row.paid}>
      {(!row.showUnentered && !row.paid && row.totalAmount !== 0) && <Button kind="ghost" size="sm" aria-label={row.totalAmount < 0 ? `${row.carLabel}からの受け取りを記録` : `${row.carLabel}への支払いを記録`} onClick={() => {
        row.toggleRef.current?.focus();
        row.onPaidChange(!row.paid);
      }}>{row.totalAmount < 0 ? '受け取りを記録' : '支払いを記録'}</Button>}
      <span role="status">{row.paid ? (row.showUnentered ? '記録済み（費用を確認）' : row.totalAmount < 0 ? '受取済み' : '支払済み') : (row.showUnentered ? '費用を入力してください' : row.totalAmount === 0 ? '支払い不要' : row.totalAmount < 0 ? '未受取' : '未払い')}</span>
    </div>
    }
    {(!row.hasSavedCarExpenses || row.expenseMessage || row.driverMenu) && <div className="settlement-car-actions">
      {row.driverMenu}
      {(!row.hasSavedCarExpenses || row.expenseMessage) && <Button className="settlement-car-edit-action" kind="ghost" size="sm" aria-label={`${row.carLabel}の${row.hasSavedCarExpenses ? "費用を確認" : "費用を入力"}`} onClick={event => row.onEdit(event, row.toggleRef)}>{row.hasSavedCarExpenses ? "費用を確認" : "費用を入力"}</Button>}
    </div>}
  </div>;
}

export default function SettlementPaymentRow({ transferUI = null, transferDetails = null, rowId, carLabel, carName, rentalLabel = '', driverNames = [], adjustedTotalPay, adjustedSplitPay, adjustedClubPay, showUnentered = false, expenseMessage = '', hasSavedCarExpenses, details, driverMenu = null, onEdit, paid = false, onPaidChange }) {
  const [open, setOpen] = useState(false);
  const toggleRef = useRef(null);
  const totalId = `settlement-car-${rowId}-total`;
  const splitId = `settlement-car-${rowId}-split`;
  const clubId = `settlement-car-${rowId}-club`;
  const splitAmount = Number(adjustedSplitPay) || 0;
  const clubAmount = Number(adjustedClubPay) || 0;
  const totalAmount = Number(adjustedTotalPay) || 0;
  const sourceRows = getPaymentSourcePresentation(totalAmount, splitAmount, clubAmount);
  const compactAmount = sourceRows.length === 1;
  const hasWideAmount = sourceRows.some(({ value }) => value?.length >= 10);
  const name = <span className="settlement-car-name">{carName}<span className="settlement-car-rental-label">{rentalLabel}</span>
      {driverNames.length > 1 && <span className="settlement-car-driver-names">運転手：{driverNames.join('、')}（車単位で一括支払い）</span>}
    </span>;
  const expenseStatusId = `settlement-car-${rowId}-expense-status`;
  const rowContext = { transferUI, rowId, paid, onPaidChange, toggleRef, totalId, describedBy: [...sourceRows.map(({ id }) => id === 'club' ? clubId : splitId), ...(expenseMessage ? [expenseStatusId] : [])].join(' '), carLabel, clubId, splitId, driverMenu, hasSavedCarExpenses, showUnentered, expenseMessage, expenseStatusId, onEdit, name, sourceRows, compactAmount, hasWideAmount, totalAmount };

  return <PaymentRowContext.Provider value={rowContext}>
    <AccordionItem className="settlement-car" title={`${carLabel} ${showUnentered ? '費用未入力' : money(totalAmount)}`} aria-label={`「${carLabel}」支払い内訳`} renderToggle={PaymentRowToggle} open={open} onHeadingClick={({ isOpen }) => setOpen(isOpen)}>
      <div className="settlement-car-details">
        <p className="settlement-detail-label">費用と調整を合計した受け渡し額です。</p>
        {details}
        {transferDetails}
        {!transferDetails && paid && <Button kind="ghost" size="sm" aria-label={`${carLabel}の支払い記録を取り消す`} onClick={() => { toggleRef.current?.focus(); onPaidChange(false); }}>記録を取り消す</Button>}
        {hasSavedCarExpenses && <Button className="settlement-car-edit-action" kind="ghost" size="sm" aria-label={`${carLabel}の費用を編集`} onClick={event => onEdit(event, toggleRef)}>費用を編集</Button>}
      </div>
    </AccordionItem>
  </PaymentRowContext.Provider>;
}
