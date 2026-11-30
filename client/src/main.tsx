import { StrictMode, lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { registerSW } from 'virtual:pwa-register';
import { AppProvider } from './lib/app';
import Home from './pages/Home';
import Conversation, { ReportLayout } from './pages/Report';
import Photo from './pages/Photo';
import Review from './pages/Review';
import { ComplaintDetails, MyComplaints } from './pages/Complaints';
import './styles.css';

const AdminApp = lazy(() => import('./admin/AdminApp'));

registerSW({ immediate: true });

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <AppProvider>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/report" element={<ReportLayout />}>
            <Route index element={<Conversation />} />
            <Route path="photo" element={<Photo />} />
            <Route path="review" element={<Review />} />
          </Route>
          <Route path="/complaints" element={<MyComplaints />} />
          <Route path="/complaints/:id" element={<ComplaintDetails />} />
          <Route
            path="/admin/*"
            element={
              <Suspense fallback={<div className="admin-loading">Loading console…</div>}>
                <AdminApp />
              </Suspense>
            }
          />
          <Route path="*" element={<Home />} />
        </Routes>
      </AppProvider>
    </BrowserRouter>
  </StrictMode>,
);
