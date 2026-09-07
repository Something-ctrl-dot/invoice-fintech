import { Routes, Route } from 'react-router-dom';
import { Link } from 'react-router-dom';
import Navbar from './components/Navbar';
import Home from './pages/Home';
import Login from './pages/Login';
import Register from './pages/Register';
import Dashboard from './pages/Dashboard';
import UploadInvoice from './pages/UploadInvoice';
import Marketplace from './pages/Marketplace';
import Admin from './pages/Admin';
import Portfolio from './pages/Portfolio';
import SecondaryMarket from './pages/SecondaryMarket';
import AutoInvest from './pages/AutoInvest';
import BuyerConfirm from './pages/BuyerConfirm';
import AIChat from './components/AIChat';
import NotificationBell from './components/NotificationBell';
import WalletHistory from './pages/WalletHistory';
import Analysis from './pages/Analysis';
import Transparency from './pages/Transparency';
import BuyerProfile from './pages/BuyerProfile';
function App() {
  return (
    <div className="min-h-screen bg-gray-50 font-sans text-gray-900">
      <Navbar />
      <div className="flex items-center gap-4">
        <NotificationBell />
        <Link to="/wallet" className="text-sm font-medium text-gray-600 hover:text-gray-900">
          Wallet
        </Link>
        <Link to="/transparency" className="text-sm font-medium text-gray-600 hover:text-gray-900">
          Transparency
        </Link>
      </div>
      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/upload" element={<UploadInvoice />} />
          <Route path="/marketplace" element={<Marketplace />} />
          <Route path="/portfolio" element={<Portfolio />} />
          <Route path="/secondary-market" element={<SecondaryMarket />} />
          <Route path="/admin" element={<Admin />} />
          <Route path="/auto-invest" element={<AutoInvest />} />
          <Route path="/buyer-confirm/:token" element={<BuyerConfirm />} />
          <Route path="/wallet" element={<WalletHistory />} />
          <Route path="/analysis/:buyerId" element={<Analysis />} />
          <Route path="/transparency" element={<Transparency />} />
          <Route path="/buyers/:id" element={<BuyerProfile />} />
        </Routes>
        <AIChat />
      </main>
    </div>
  );
}

export default App;