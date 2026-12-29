import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AuthErrorBanner } from './components/AuthErrorBanner';
import { AuthModal } from './components/AuthModal';
import { BottomNav } from './components/BottomNav';
import { CallOverlay } from './components/CallOverlay';
import InstallPrompt from './components/InstallPrompt';
import { ResetPasswordModal } from './components/ResetPasswordModal';
import { SetupBanner } from './components/SetupBanner';
import { TopHeader } from './components/TopHeader';
import { AuthProvider } from './contexts/AuthContext';
import { CallProvider } from './contexts/CallContext';
import { ChatPage } from './pages/ChatPage';
import { HomePage } from './pages/HomePage';
import { MessagesPage } from './pages/MessagesPage';
import { NotificationsPage } from './pages/NotificationsPage';
import { ProfilePage } from './pages/ProfilePage';
import { SearchPage } from './pages/SearchPage';

function AppShell() {
  const location = useLocation();
  const isChatRoute = /^\/messages\/.+/.test(location.pathname);

  return (
    <div className="min-h-dvh bg-[#09090b] text-zinc-100">
      <TopHeader />

      <main
        className={`mx-auto min-h-[calc(100dvh-7rem)] max-w-[600px] border-x border-zinc-800/50 ${
          isChatRoute ? 'pb-14' : 'pb-20'
        }`}
      >
        <SetupBanner />
        <AuthErrorBanner />
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/search" element={<SearchPage />} />
          <Route path="/notifications" element={<NotificationsPage />} />
          <Route path="/messages" element={<MessagesPage />} />
          <Route path="/messages/:conversationId" element={<ChatPage />} />
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/u/:username" element={<ProfilePage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>

      <BottomNav />
      <AuthModal />
      <ResetPasswordModal />
      <CallOverlay />
      <InstallPrompt />
    </div>
  );
}

export function App() {
  return (
    <AuthProvider>
      <CallProvider>
        <BrowserRouter>
          <AppShell />
        </BrowserRouter>
      </CallProvider>
    </AuthProvider>
  );
}

export default App;

