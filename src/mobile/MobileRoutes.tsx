import { Navigate, Route, Routes } from 'react-router-dom';
import { MobileAssistant } from './MobileAssistant';
import { MobileCalendar } from './MobileCalendar';
import { MobileFocus } from './MobileFocus';
import { MobileGoals } from './MobileGoals';
import { MobileHabits } from './MobileHabits';
import { MobileInbox } from './MobileInbox';
import { MobileJournal } from './MobileJournal';
import { MobilePlans } from './MobilePlans';
import { MobileShell } from './MobileShell';
import { MobileStats } from './MobileStats';
import { MobileToday } from './MobileToday';

export function MobileRoutes() {
  return (
    <Routes>
      <Route element={<MobileShell />}>
        <Route index element={<Navigate to="/hom-nay" replace />} />
        <Route path="/hom-nay" element={<MobileToday />} />
        <Route path="/hop-viec" element={<MobileInbox />} />
        <Route path="/lich" element={<MobileCalendar />} />
        <Route path="/muc-tieu" element={<MobileGoals />} />
        <Route path="/thoi-quen" element={<MobileHabits />} />
        <Route path="/tap-trung" element={<MobileFocus />} />
        <Route path="/thong-ke" element={<MobileStats />} />
        <Route path="/nhat-ky" element={<MobileJournal />} />
        <Route path="/tro-ly" element={<MobileAssistant />} />
        <Route path="/goi" element={<MobilePlans />} />
        <Route path="*" element={<Navigate to="/hom-nay" replace />} />
      </Route>
    </Routes>
  );
}
