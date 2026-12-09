import "./global.css";

import { Toaster } from "@/components/ui/toaster";
import { createRoot } from "react-dom/client";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { DashboardThemeProvider } from "@/components/InventoryTheme";
import { DeletePasswordGate } from "@/components/DeletePasswordGate";
import { NotificationAlertsProvider } from "@/components/NotificationAlerts";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { lazy, Suspense } from "react";
import DashboardLoader from "./components/DashboardLoader";
import Index from "./pages/Index";
const Admin = lazy(() => import("./pages/Admin"));
const Products = lazy(() => import("./pages/Products"));
const Options = lazy(() => import("./pages/Options"));
const Stores = lazy(() => import("./pages/Stores"));
const StockTransfer = lazy(() => import("./pages/StockTransfer"));
const ClosingStock = lazy(() => import("./pages/ClosingStock"));
const Notifications = lazy(() => import("./pages/Notifications"));
const Purchases = lazy(() => import("./pages/Purchases"));
const SaleDataImport = lazy(() => import("./pages/SaleDataImport"));
const SalesReport = lazy(() => import("./pages/SalesReport"));
const LiveStock = lazy(() => import("./pages/LiveStock"));
const UserManagement = lazy(() => import("./pages/UserManagement"));
const LoginLogs = lazy(() => import("./pages/LoginLogs"));
const VariationReport = lazy(() => import("./pages/VariationReport"));
const StoreTransactions = lazy(() => import("./pages/StoreTransactions"));
const WebsiteOrders = lazy(() => import("./pages/WebsiteOrders"));
const WebsiteReport = lazy(() => import("./pages/WebsiteReport"));
const WebsiteDashboard = lazy(() => import("./pages/WebsiteDashboard"));
const LocationSaleQty = lazy(() => import("./pages/LocationSaleQty"));
const StoreInOut = lazy(() => import("./pages/StoreInOut"));
const NotFound = lazy(() => import("./pages/NotFound"));

const queryClient = new QueryClient();

const App = () => (
  <DashboardThemeProvider>
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
      <Toaster />
      <Sonner />
      <DeletePasswordGate />
      <NotificationAlertsProvider>
      <BrowserRouter>
        <Suspense fallback={<main className="flex min-h-screen items-center justify-center bg-[#020b1f]"><DashboardLoader className="min-h-screen" /></main>}>
        <Routes>
          <Route path="/" element={<Index />} />
          <Route path="/dashboard" element={<Admin />} />
          <Route path="/dashboard/products" element={<Products />} />
          <Route path="/dashboard/products/new" element={<Products />} />
          <Route path="/dashboard/products/:productId/edit" element={<Products />} />
          <Route path="/dashboard/options" element={<Options />} />
          <Route path="/dashboard/stores" element={<Stores />} />
          <Route path="/dashboard/stores/new" element={<Stores />} />
          <Route path="/dashboard/stores/:storeId/edit" element={<Stores />} />
          <Route path="/dashboard/transfers" element={<StockTransfer />} />
          <Route path="/dashboard/transfers/new" element={<StockTransfer />} />
          <Route path="/dashboard/transfers/:transferId" element={<StockTransfer />} />
          <Route path="/dashboard/transfers/:transferId/edit" element={<StockTransfer />} />
          <Route path="/dashboard/closing-stock" element={<ClosingStock />} />
          <Route path="/dashboard/closing-stock/new" element={<ClosingStock />} />
          <Route path="/dashboard/closing-stock/:closingStockId" element={<ClosingStock />} />
          <Route path="/dashboard/closing-stock/:closingStockId/edit" element={<ClosingStock />} />
          <Route path="/dashboard/purchases" element={<Purchases />} />
          <Route path="/dashboard/purchases/new" element={<Purchases />} />
          <Route path="/dashboard/purchases/:purchaseId" element={<Purchases />} />
          <Route path="/dashboard/purchases/:purchaseId/edit" element={<Purchases />} />
          <Route path="/dashboard/notifications" element={<Notifications />} />
          <Route path="/dashboard/sale-data-import" element={<SaleDataImport />} />
          <Route path="/dashboard/sales-report" element={<SalesReport />} />
          <Route path="/dashboard/live-stock" element={<LiveStock />} />
          <Route path="/dashboard/users" element={<UserManagement />} />
          <Route path="/dashboard/login-logs" element={<LoginLogs />} />
          <Route path="/dashboard/variation-report" element={<VariationReport />} />
          <Route path="/dashboard/store-transactions" element={<StoreTransactions />} />
          <Route path="/dashboard/website-dashboard" element={<WebsiteDashboard />} />
          <Route path="/dashboard/website-orders" element={<WebsiteOrders />} />
          <Route path="/dashboard/website-report" element={<WebsiteReport />} />
          <Route path="/dashboard/website-report/location-sale-qty" element={<LocationSaleQty />} />
          <Route path="/dashboard/store-in-out" element={<StoreInOut />} />
          {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
          <Route path="*" element={<NotFound />} />
        </Routes>
        </Suspense>
      </BrowserRouter>
      </NotificationAlertsProvider>
      </TooltipProvider>
    </QueryClientProvider>
  </DashboardThemeProvider>
);

createRoot(document.getElementById("root")!).render(<App />);
