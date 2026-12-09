import "dotenv/config";
import express from "express";
import cors from "cors";
import { handleDemo } from "./routes/demo";
import { currentUser, createManagedUser, deleteManagedUser, listLoginLogs, listManagedUsers, login, logout, register, resetManagedUserPassword, updateManagedUser } from "./routes/auth";
import { deleteAllWebsiteOrderImports, deleteWebsiteOrderImport, importWebsiteOrders, exportWebsiteLocationSaleReport, getWebsiteOrderDashboard, listWebsiteColumnValues, listWebsiteLocationSaleReport, listWebsiteOrderImports } from "./routes/websiteOrders";
import { listPurchases, countPendingApprovals, createPurchase, updatePurchase, deletePurchase, decidePurchase, createProduct, updateProduct, deleteProduct, createOption, updateOption, deleteOption, listProducts, listProductChangeLog, listOptions, nextProductId, createStore, listStores, getLastStockUpdate, saveLastStockUpdate, nextStoreId, updateStore, deleteStore, createStockTransfer, updateStockTransfer, deleteStockTransfer, listStockTransfers, summarizeStoreTransfers, nextClosingStockId, listClosingStocks, createClosingStock, updateClosingStock, deleteClosingStock, decideClosingStock, liveClosingStock, dailyVariationReport, storeInOutReport, listSalesImports, deleteSalesImport, listSalesReport, importSalesWorkbook, listTransferImages, uploadTransferImage, getTransferImage, deleteTransferImage, listClosingStockImages, uploadClosingStockImage, getClosingStockImage, deleteClosingStockImage, listPurchaseImages, uploadPurchaseImage, getPurchaseImage, deletePurchaseImage } from "./routes/inventory";

export function createServer() {
  const app = express();
  app.set("trust proxy", 1);

  const allowedOrigins = (process.env.CORS_ORIGINS ?? "").split(",").map((origin) => origin.trim()).filter(Boolean);
  const isTrustedOrigin = (origin: string, host: string | undefined) => {
    if (allowedOrigins.includes(origin)) return true;
    try {
      return new URL(origin).host === host;
    } catch {
      return false;
    }
  };

  // Middleware
  app.use(cors({ origin: allowedOrigins.length > 0 ? allowedOrigins : false, credentials: true }));
  app.use("/api", (request, response, next) => {
    if (request.method === "GET" || request.method === "HEAD" || request.method === "OPTIONS") {
      next();
      return;
    }
    const origin = request.get("origin");
    const allowed = origin ? isTrustedOrigin(origin, request.get("host")) : request.get("sec-fetch-site") !== "cross-site";
    if (!allowed) {
      response.status(403).json({ message: "Cross-site request blocked." });
      return;
    }
    next();
  });
  app.use(express.json({ limit: "10kb" }));
  app.use(express.urlencoded({ extended: true }));

  // Example API routes
  app.get("/api/ping", (_req, res) => {
    const ping = process.env.PING_MESSAGE ?? "ping";
    res.json({ message: ping });
  });

  app.get("/api/demo", handleDemo);

  app.post("/api/auth/register", register);
  app.post("/api/auth/login", login);
  app.get("/api/auth/users", listManagedUsers);
  app.get("/api/auth/login-logs", listLoginLogs);
  app.post("/api/auth/users", createManagedUser);
  app.put("/api/auth/users/:userId", updateManagedUser);
  app.put("/api/auth/users/:userId/password", resetManagedUserPassword);
  app.delete("/api/auth/users/:userId", deleteManagedUser);
  app.get("/api/auth/me", currentUser);
  app.post("/api/auth/logout", logout);

  app.get("/api/inventory/products", listProducts);
  app.get("/api/inventory/products/:productId/change-log", listProductChangeLog);
  app.get("/api/inventory/products/next-id", nextProductId);
  app.post("/api/inventory/products", createProduct);
  app.put("/api/inventory/products/:productId", updateProduct);
  app.delete("/api/inventory/products/:productId", deleteProduct);
  app.get("/api/inventory/options", listOptions);
  app.post("/api/inventory/options", createOption);
  app.put("/api/inventory/options", updateOption);
  app.delete("/api/inventory/options", deleteOption);
  app.get("/api/inventory/stores", listStores);
  app.get("/api/inventory/last-stock-update", getLastStockUpdate);
  app.put("/api/inventory/last-stock-update", saveLastStockUpdate);
  app.get("/api/inventory/stores/next-id", nextStoreId);
  app.post("/api/inventory/stores", createStore);
  app.put("/api/inventory/stores/:storeId", updateStore);
  app.delete("/api/inventory/stores/:storeId", deleteStore);
  app.get("/api/inventory/transfers", listStockTransfers);
  app.get("/api/inventory/transfers/summary", summarizeStoreTransfers);
  app.post("/api/inventory/transfers", createStockTransfer);
  app.put("/api/inventory/transfers/:transferId", updateStockTransfer);
  app.delete("/api/inventory/transfers/:transferId", deleteStockTransfer);
  app.get("/api/inventory/transfers/:transferId/images", listTransferImages);
  app.post("/api/inventory/transfers/:transferId/images", express.raw({ type: "image/*", limit: "10mb" }), uploadTransferImage);
  app.get("/api/inventory/transfers/:transferId/images/:imageId", getTransferImage);
  app.delete("/api/inventory/transfers/:transferId/images/:imageId", deleteTransferImage);
  app.get("/api/inventory/closing-stocks/:closingStockId/images", listClosingStockImages);
  app.post("/api/inventory/closing-stocks/:closingStockId/images", express.raw({ type: "image/*", limit: "10mb" }), uploadClosingStockImage);
  app.get("/api/inventory/closing-stocks/:closingStockId/images/:imageId", getClosingStockImage);
  app.delete("/api/inventory/closing-stocks/:closingStockId/images/:imageId", deleteClosingStockImage);
  app.get("/api/inventory/closing-stocks", listClosingStocks);
  app.get("/api/inventory/closing-stocks/live-stock", liveClosingStock);
  app.get("/api/inventory/reports/variation", dailyVariationReport);
  app.get("/api/inventory/reports/store-in-out", storeInOutReport);
  app.get("/api/inventory/closing-stocks/next-id", nextClosingStockId);
  app.post("/api/inventory/closing-stocks", createClosingStock);
  app.put("/api/inventory/closing-stocks/:closingStockId", updateClosingStock);
  app.delete("/api/inventory/closing-stocks/:closingStockId", deleteClosingStock);
  app.post("/api/inventory/closing-stocks/:closingStockId/decision", decideClosingStock);
  app.get("/api/inventory/purchases", listPurchases);
  app.get("/api/inventory/pending-count", countPendingApprovals);
  app.post("/api/inventory/purchases", createPurchase);
  app.put("/api/inventory/purchases/:purchaseId", updatePurchase);
  app.delete("/api/inventory/purchases/:purchaseId", deletePurchase);
  app.post("/api/inventory/purchases/:purchaseId/decision", decidePurchase);
  app.get("/api/inventory/purchases/:purchaseId/images", listPurchaseImages);
  app.post("/api/inventory/purchases/:purchaseId/images", express.raw({ type: "image/*", limit: "10mb" }), uploadPurchaseImage);
  app.get("/api/inventory/purchases/:purchaseId/images/:imageId", getPurchaseImage);
  app.delete("/api/inventory/purchases/:purchaseId/images/:imageId", deletePurchaseImage);
  app.get("/api/inventory/sales/imports", listSalesImports);
  app.delete("/api/inventory/sales/imports/:saleImportId", deleteSalesImport);
  app.get("/api/inventory/sales/report", listSalesReport);
  app.get("/api/inventory/website-orders/imports", listWebsiteOrderImports);
  app.get("/api/inventory/website-orders/dashboard", getWebsiteOrderDashboard);
  app.get("/api/inventory/website-orders/location-sale-report", listWebsiteLocationSaleReport);
  app.get("/api/inventory/website-orders/location-sale-report.xlsx", exportWebsiteLocationSaleReport);
  app.get("/api/inventory/website-orders/options/:column", listWebsiteColumnValues);
  app.post("/api/inventory/website-orders/import", express.raw({ type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", limit: "10mb" }), importWebsiteOrders);
  app.delete("/api/inventory/website-orders/imports", deleteAllWebsiteOrderImports);
  app.delete("/api/inventory/website-orders/imports/:importId", deleteWebsiteOrderImport);
  app.post("/api/inventory/sales/import", express.raw({ type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", limit: "10mb" }), importSalesWorkbook);

  return app;
}
