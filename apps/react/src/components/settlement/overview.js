import { getVehicleExpenseStatus } from './presentation.js';

// A display model only. Recording amounts and reconciling differences is a
// separate persistence change. A boolean payment is never an amount receipt.
export function getSettlementOverview(data, state, result, settlement, issues = []) {
  const vehicles = result.cars.map(car => {
    const status = getVehicleExpenseStatus(state.cars?.[car.name] || {}, settlement);
    const needsInput = !status.hasSavedExpenses || status.hasPartialExpenses || status.movement.kind === 'invalid' || (status.movement.missingFields.length > 0 && status.movement.missingFields.length < status.movement.fields.length);
    return { name: car.name, needsInput, needsTransfer: car.adjustedTotalPay !== 0, paid: Boolean(state.driverPaid?.[car.name]) };
  });
  const incomplete = vehicles.filter(car => car.needsInput).length;
  const pending = vehicles.filter(car => car.needsTransfer && !car.paid).length;
  return {
    incomplete, pending,
    provisional: incomplete > 0 || issues.length > 0,
    // Describe the existing marks, without claiming that the amounts were reconciled.
    recordsComplete: vehicles.length > 0 && incomplete === 0 && pending === 0
      && result.paidCount === result.payerCount && issues.length === 0,
  };
}
