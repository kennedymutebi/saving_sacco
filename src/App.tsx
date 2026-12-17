import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { AppToaster } from './components/AppToaster';
import { AuthProvider } from './context/AuthContext';
import { RealtimeProvider } from './context/RealtimeContext';
import { AdminUnreadProvider } from './context/AdminUnreadContext';
import LoginPage from './pages/Login';

import DashboardPage from './pages/DashboardPage';
import SignupPage from './pages/SignupPage';
import AddSavingsPage from './pages/AddSavingsPage';
import ManageMembersPage from './pages/ManageMembersPage';
import MonthlySavingsPage from './pages/MonthlySavingsPage';
import Layout from './components/Pagelayout';
import ViewSavingsPage from './pages/ViewSavingsPage';

import ProtectedRoute from './components/ProtectedRoute';
import ForgotPassword from './pages/ForgotPassword';
import WithdrawPage from './pages/WithdrawPage';
import CollectorsPage from './pages/CollectorsPage';
import ReportsPage from './pages/ReportsPage';
import MemberCodesPage from './pages/MemberCodesPage';
import MessagesPage from './pages/MessagesPage';
import NotificationsPage from './pages/NotificationsPage';


function App() {
  return (
    <AuthProvider>
      <RealtimeProvider>
        <AdminUnreadProvider>
          <AppToaster />
          <Router>
        <Routes>
          {/* Public routes */}
          <Route path="/login" element={<LoginPage />} />
          <Route path="/signup" element={<SignupPage />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          
          {/* OTP Verification Route */}
          

          {/* Protected Change Password Route (outside Layout) */}
          

          {/* Protected routes wrapped in Layout */}
          <Route 
            path="/dashboard" 
            element={
              <ProtectedRoute>
                <Layout />
              </ProtectedRoute>
            }
          >
            <Route index element={<DashboardPage />} />
            <Route path="ViewSavingsPage" element={<ViewSavingsPage />} />
            <Route path="AddSavingsPage" element={<AddSavingsPage />} />
            <Route path="manage-member" element={<ManageMembersPage />} />
            <Route path="member-codes" element={<MemberCodesPage />} />
            <Route path="messages" element={<MessagesPage />} />
            <Route path="notifications" element={<NotificationsPage />} />
            <Route path="MonthlySavingsPage" element={<MonthlySavingsPage />} />
            <Route path="/dashboard/WithdrawPage" element={<WithdrawPage />} />
            <Route path="CollectorsPage" element={<CollectorsPage />} />
            <Route path="/dashboard/ReportsPage" element={<ReportsPage />} />
          </Route>

          {/* Default route */}
          <Route path="/" element={<Navigate to="/login" replace />} />

          {/* Catch all */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Router>
        </AdminUnreadProvider>
      </RealtimeProvider>
    </AuthProvider>
  );
}

export default App;