import { Navigate, Route, Routes } from 'react-router-dom';
import { AdminGate } from './AdminGate';
import { AdminHome } from './AdminHome';
import { AppearancePage } from './AppearancePage';
import { DataToolsPage } from './DataToolsPage';
import { HolidaysPage } from './HolidaysPage';
import { LeaveBalancesPage } from './LeaveBalancesPage';
import { ModeConfigPage } from './ModeConfigPage';
import { JobsPage } from './JobsPage';
import { SecurityPage } from './SecurityPage';
import { SharedConfigPage } from './SharedConfigPage';

export function AdminPage() {
  return (
    <AdminGate>
      <Routes>
        <Route index element={<AdminHome />} />
        <Route path="security" element={<SecurityPage />} />
        <Route path="shared" element={<SharedConfigPage />} />
        <Route path="holidays" element={<HolidaysPage />} />
        <Route path="leaves" element={<LeaveBalancesPage />} />
        <Route path="data" element={<DataToolsPage />} />
        <Route path="appearance" element={<AppearancePage />} />
        <Route path="jobs" element={<JobsPage />} />
        <Route path="jobs/:jobId" element={<ModeConfigPage />} />
        <Route path="*" element={<Navigate to="/admin/jobs" replace />} />
      </Routes>
    </AdminGate>
  );
}
