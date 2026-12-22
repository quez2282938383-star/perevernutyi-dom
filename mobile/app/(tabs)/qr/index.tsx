import { isStaff } from '@shared/types';
import { CashierScanner } from '@/screens/CashierScanner';
import { VisitorTicket } from '@/screens/VisitorTicket';
import { useAuth } from '@/store/auth';

/** Одна вкладка, два назначения: посетитель показывает билет, кассир проверяет. */
export default function QrScreen() {
  const role = useAuth((s) => s.user?.role);
  return isStaff(role) ? <CashierScanner /> : <VisitorTicket />;
}
