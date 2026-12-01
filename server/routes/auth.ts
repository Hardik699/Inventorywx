import { createHash, randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import type { RequestHandler } from "express";
import { MongoClient, type Db } from "mongodb";

const scrypt = promisify(scryptCallback);
const SESSION_COOKIE = "inventory_session";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;

type UserRole = "admin" | "store_admin" | "account" | "co" | "store";

const managedRoles: UserRole[] = ["admin", "store", "store_admin", "account", "co"];
export const allWarehousesStoreId = "all";

export function hasAllWarehouses(user: { role: UserRole; storeId?: string }) {
  return user.role === "co" && user.storeId === allWarehousesStoreId;
}

async function isValidWarehouseAssignment(database: Db, role: UserRole, storeId: string) {
  if (storeId === allWarehousesStoreId) return role === "co" || role === "admin";
  return Boolean(await database.collection("stores").findOne({ storeId }));
}

type UserRecord = {
  userId: string;
  passwordHash: string;
  role?: UserRole | "user";
  storeId?: string;
  canEditClosingStock?: boolean;
  createdAt: Date;
};

type SessionRecord = {
  tokenHash: string;
  userId: string;
  role?: UserRole;
  storeId?: string;
  expiresAt: Date;
};

type LoginLogRecord = {
  userId: string;
  role: UserRole;
  storeId?: string;
  loggedInAt: Date;
  ipAddress: string;
  userAgent: string;
  location: string;
};

let mongo: MongoClient | undefined;
let db: Db | undefined;
let indexesReady: Promise<void> | undefined;

function getAdminUserId() {
  return process.env.ADMIN_USER_ID?.trim().toLowerCase() || "admin";
}

export function getDatabase() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI is not configured");
  if (!mongo) {
    mongo = new MongoClient(uri, { serverSelectionTimeoutMS: 5000 });
    db = mongo.db("HardikH");
    indexesReady = Promise.all([
      db.collection<UserRecord>("users").createIndex({ userId: 1 }, { unique: true }),
      db.collection<SessionRecord>("sessions").createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
      db.collection<LoginLogRecord>("login_logs").createIndex({ loggedInAt: -1 }),
    ]).then(() => undefined);
  }
  return { database: db!, client: mongo!, ready: indexesReady! };
}

function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

function passwordMatches(password: string, expectedPassword: string) {
  const actual = createHash("sha256").update(password).digest();
  const expected = createHash("sha256").update(expectedPassword).digest();
  return timingSafeEqual(actual, expected);
}

function readSessionToken(request: Parameters<RequestHandler>[0]) {
  const cookies = request.headers.cookie?.split(";") ?? [];
  const sessionCookie = cookies.map((cookie) => cookie.trim()).find((cookie) => cookie.startsWith(`${SESSION_COOKIE}=`));
  return sessionCookie?.slice(SESSION_COOKIE.length + 1);
}

function setSessionCookie(response: Parameters<RequestHandler>[1], token: string) {
  response.setHeader("Set-Cookie", `${SESSION_COOKIE}=${token}; HttpOnly; SameSite=None; Secure; Partitioned; Path=/; Max-Age=${SESSION_TTL_SECONDS}`);
}

function clearSessionCookie(response: Parameters<RequestHandler>[1]) {
  response.setHeader("Set-Cookie", `${SESSION_COOKIE}=; HttpOnly; SameSite=None; Secure; Partitioned; Path=/; Max-Age=0`);
}

async function createPasswordHash(password: string) {
  const salt = randomBytes(16);
  const derivedKey = (await scrypt(password, salt, 64)) as Buffer;
  return `${salt.toString("hex")}:${derivedKey.toString("hex")}`;
}

async function verifyPassword(password: string, storedHash: string) {
  const [saltHex, keyHex] = storedHash.split(":");
  if (!saltHex || !keyHex) return false;
  const actual = (await scrypt(password, Buffer.from(saltHex, "hex"), 64)) as Buffer;
  const expected = Buffer.from(keyHex, "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

function validCredentials(userId: unknown, password: unknown): userId is string {
  return (
    typeof userId === "string" &&
    /^[a-zA-Z0-9._-]{3,40}$/.test(userId.trim()) &&
    typeof password === "string" &&
    password.length >= 8 &&
    Buffer.byteLength(password, "utf8") <= 128
  );
}

function clientIp(request: Parameters<RequestHandler>[0]) {
  return request.ip ?? request.socket.remoteAddress ?? "";
}

function isPrivateAddress(ip: string) {
  return /^(::1|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|fc|fd|::ffff:(127|10|192\.168)\.)/i.test(ip) || ip === "";
}

async function lookupLocation(request: Parameters<RequestHandler>[0], ip: string) {
  const vercelCity = request.get("x-vercel-ip-city");
  const vercelCountry = request.get("x-vercel-ip-country");
  if (vercelCountry) return [decodeURIComponent(vercelCity ?? ""), request.get("x-vercel-ip-country-region") ?? "", vercelCountry].filter(Boolean).join(", ");
  const cfCountry = request.get("cf-ipcountry");
  if (cfCountry) return [request.get("cf-ipcity") ?? "", request.get("cf-region") ?? "", cfCountry].filter(Boolean).join(", ");
  if (isPrivateAddress(ip)) return "Local network";
  try {
    const response = await fetch(`https://ipapi.co/${encodeURIComponent(ip)}/json/`, { signal: AbortSignal.timeout(3000) });
    if (!response.ok) return "Unknown";
    const data = (await response.json()) as { city?: string; region?: string; country_name?: string; error?: boolean };
    if (data.error) return "Unknown";
    return [data.city, data.region, data.country_name].filter(Boolean).join(", ") || "Unknown";
  } catch {
    return "Unknown";
  }
}

async function recordLogin(database: Db, request: Parameters<RequestHandler>[0], userId: string, role: UserRole, storeId?: string) {
  const ipAddress = clientIp(request);
  try {
    await database.collection<LoginLogRecord>("login_logs").insertOne({
      userId,
      role,
      ...(storeId ? { storeId } : {}),
      loggedInAt: new Date(),
      ipAddress,
      userAgent: request.get("user-agent") ?? "",
      location: await lookupLocation(request, ipAddress),
    });
  } catch (error) {
    console.error("Failed to record login", error);
  }
}

async function startSession(database: Db, request: Parameters<RequestHandler>[0], userId: string, role: UserRole, response: Parameters<RequestHandler>[1], storeId?: string) {
  failedLogins.delete(clientIp(request));
  const token = randomBytes(32).toString("hex");
  await database.collection<SessionRecord>("sessions").insertOne({
    tokenHash: hashToken(token),
    userId,
    role,
    ...(storeId ? { storeId } : {}),
    expiresAt: new Date(Date.now() + SESSION_TTL_SECONDS * 1000),
  });
  await recordLogin(database, request, userId, role, storeId);
  setSessionCookie(response, token);
}

function databaseError(response: Parameters<RequestHandler>[1]) {
  return response.status(503).json({ message: "Authentication is temporarily unavailable. Please try again." });
}

export const register: RequestHandler = (_request, response) => {
  response.status(403).json({ message: "Ask your administrator to create a workspace account." });
};

const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_FAILURES = 20;
const failedLogins = new Map<string, { count: number; resetAt: number }>();

function loginBlocked(ip: string) {
  const entry = failedLogins.get(ip);
  if (!entry) return false;
  if (entry.resetAt <= Date.now()) {
    failedLogins.delete(ip);
    return false;
  }
  return entry.count >= LOGIN_MAX_FAILURES;
}

function recordFailedLogin(ip: string) {
  const now = Date.now();
  const entry = failedLogins.get(ip);
  if (!entry || entry.resetAt <= now) failedLogins.set(ip, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
  else entry.count += 1;
}

export const login: RequestHandler = async (request, response) => {
  const { userId, password } = request.body ?? {};
  if (!validCredentials(userId, password)) {
    response.status(400).json({ message: "Enter a valid user ID and password." });
    return;
  }
  const ip = clientIp(request);
  if (loginBlocked(ip)) {
    response.status(429).json({ message: "Too many failed sign-in attempts. Try again later." });
    return;
  }

  try {
    const { database, ready } = getDatabase();
    await ready;
    const normalizedUserId = userId.trim().toLowerCase();
    const users = database.collection<UserRecord>("users");
    const adminUserId = getAdminUserId();
    if (normalizedUserId === adminUserId) {
      const adminPassword = process.env.ADMIN_PASSWORD;
      if (!adminPassword || adminPassword.length < 6) {
        response.status(503).json({ message: "Admin access is not configured. Set ADMIN_PASSWORD to a secret of at least 6 characters." });
        return;
      }
      if (!passwordMatches(password, adminPassword)) {
        recordFailedLogin(ip);
        response.status(401).json({ message: "User ID or password is incorrect." });
        return;
      }
      const passwordHash = await createPasswordHash(password);
      await users.updateOne(
        { userId: adminUserId },
        { $set: { passwordHash, role: "admin" }, $setOnInsert: { createdAt: new Date() } },
        { upsert: true },
      );
      await startSession(database, request, adminUserId, "admin", response);
      response.status(200).json({ message: "Signed in.", role: "admin" });
      return;
    }

    const user = await users.findOne({ userId: normalizedUserId });
    if (!user || !(await verifyPassword(password, user.passwordHash))) {
      recordFailedLogin(ip);
      response.status(401).json({ message: "User ID or password is incorrect." });
      return;
    }
    const role = normalizeUserRole(user.role);
    if (!user.storeId) {
      response.status(403).json({ message: "Your account needs a warehouse assignment. Contact your administrator." });
      return;
    }
    await startSession(database, request, normalizedUserId, role, response, user.storeId);
    response.status(200).json({ message: "Signed in.", role });
  } catch {
    databaseError(response);
  }
};

export function normalizeUserRole(role?: UserRole | "user"): UserRole {
  if (role === "admin" || role === "store_admin" || role === "account" || role === "co") return role;
  return "store";
}

function isManagedUserId(value: unknown): value is string {
  return typeof value === "string" && /^[a-zA-Z0-9._-]{3,40}$/.test(value) && value.trim().toLowerCase() !== getAdminUserId();
}

function isManagedRole(value: unknown): value is UserRole {
  return typeof value === "string" && managedRoles.includes(value as UserRole);
}

async function requireAdmin(request: Parameters<RequestHandler>[0], response: Parameters<RequestHandler>[1]) {
  const session = await getAuthenticatedSession(request);
  if (!session) {
    response.status(401).json({ message: "Please sign in." });
    return null;
  }
  if (session.role !== "admin") {
    response.status(403).json({ message: "Only an administrator can manage users." });
    return null;
  }
  return getDatabase();
}

export const listManagedUsers: RequestHandler = async (request, response) => {
  try {
    const databaseContext = await requireAdmin(request, response);
    if (!databaseContext) return;
    const { database, ready } = databaseContext;
    await ready;
    const [users, stores] = await Promise.all([
      database.collection<UserRecord>("users").find({ userId: { $ne: getAdminUserId() } }, { projection: { passwordHash: 0 } }).sort({ createdAt: -1 }).toArray(),
      database.collection<{ storeId: string; name: string }>("stores").find({}, { projection: { storeId: 1, name: 1 } }).toArray(),
    ]);
    const storeNames = new Map(stores.map((store) => [store.storeId, store.name]));
    response.status(200).json(users.map((user) => ({
      userId: user.userId,
      role: normalizeUserRole(user.role),
      storeId: user.storeId ?? "",
      storeName: user.storeId === allWarehousesStoreId ? "All warehouses" : user.storeId ? storeNames.get(user.storeId) ?? "Warehouse unavailable" : "Unassigned",
      canEditClosingStock: user.canEditClosingStock !== false,
      createdAt: user.createdAt,
    })));
  } catch {
    databaseError(response);
  }
};

export const listLoginLogs: RequestHandler = async (request, response) => {
  try {
    const databaseContext = await requireAdmin(request, response);
    if (!databaseContext) return;
    const { database, ready } = databaseContext;
    await ready;
    const [logs, stores] = await Promise.all([
      database.collection<LoginLogRecord>("login_logs").find({}, { projection: { _id: 0 } }).sort({ loggedInAt: -1 }).limit(500).toArray(),
      database.collection<{ storeId: string; name: string }>("stores").find({}, { projection: { storeId: 1, name: 1 } }).toArray(),
    ]);
    const storeNames = new Map(stores.map((store) => [store.storeId, store.name]));
    response.status(200).json(logs.map((log) => ({
      ...log,
      role: normalizeUserRole(log.role),
      storeName: log.storeId === allWarehousesStoreId ? "All warehouses" : log.storeId ? storeNames.get(log.storeId) ?? "Warehouse unavailable" : "",
    })));
  } catch {
    databaseError(response);
  }
};

export const createManagedUser: RequestHandler = async (request, response) => {
  const { userId, password, role, storeId } = request.body ?? {};
  const assignedStoreId = role === "admin" ? allWarehousesStoreId : typeof storeId === "string" ? storeId.trim() : "";
  if (!validCredentials(userId, password) || !isManagedRole(role) || !assignedStoreId) {
    response.status(400).json({ message: "Enter a valid user ID, password, role, and warehouse." });
    return;
  }
  const normalizedUserId = userId.trim().toLowerCase();
  if (normalizedUserId === getAdminUserId()) {
    response.status(400).json({ message: "That user ID is reserved." });
    return;
  }
  try {
    const databaseContext = await requireAdmin(request, response);
    if (!databaseContext) return;
    const { database, ready } = databaseContext;
    await ready;
    if (!(await isValidWarehouseAssignment(database, role, assignedStoreId))) {
      response.status(400).json({ message: "Choose an existing warehouse." });
      return;
    }
    const passwordHash = await createPasswordHash(password);
    await database.collection<UserRecord>("users").insertOne({ userId: normalizedUserId, passwordHash, role, storeId: assignedStoreId, createdAt: new Date() });
    response.status(201).json({ userId: normalizedUserId, role, storeId: assignedStoreId });
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === 11000) {
      response.status(409).json({ message: "That user ID is already in use." });
      return;
    }
    databaseError(response);
  }
};

export const updateManagedUser: RequestHandler = async (request, response) => {
  const targetUserId = request.params.userId;
  const { role, storeId, canEditClosingStock } = request.body ?? {};
  const assignedStoreId = role === "admin" ? allWarehousesStoreId : typeof storeId === "string" ? storeId.trim() : "";
  if (!isManagedUserId(targetUserId) || !isManagedRole(role) || !assignedStoreId || typeof canEditClosingStock !== "boolean") {
    response.status(400).json({ message: "Choose a valid user, role, and warehouse." });
    return;
  }
  try {
    const databaseContext = await requireAdmin(request, response);
    if (!databaseContext) return;
    const { database, ready } = databaseContext;
    await ready;
    if (!(await isValidWarehouseAssignment(database, role, assignedStoreId))) {
      response.status(400).json({ message: "Choose an existing warehouse." });
      return;
    }
    if (targetUserId.trim().toLowerCase() === getAdminUserId()) {
      response.status(400).json({ message: "The administrator account cannot be edited here." });
      return;
    }
    const result = await database.collection<UserRecord>("users").updateOne(
      { userId: targetUserId.trim().toLowerCase() },
      { $set: { role, storeId: assignedStoreId, canEditClosingStock } },
    );
    if (!result.matchedCount) {
      response.status(404).json({ message: "User not found." });
      return;
    }
    response.status(200).json({ message: "User access updated." });
  } catch {
    databaseError(response);
  }
};

export const resetManagedUserPassword: RequestHandler = async (request, response) => {
  const targetUserId = request.params.userId;
  const { password } = request.body ?? {};
  if (!isManagedUserId(targetUserId) || typeof password !== "string" || password.length < 8 || Buffer.byteLength(password, "utf8") > 128) {
    response.status(400).json({ message: "Enter a password of at least 8 characters." });
    return;
  }
  try {
    const databaseContext = await requireAdmin(request, response);
    if (!databaseContext) return;
    const { database, ready } = databaseContext;
    await ready;
    const normalizedUserId = targetUserId.trim().toLowerCase();
    const passwordHash = await createPasswordHash(password);
    const result = await database.collection<UserRecord>("users").updateOne({ userId: normalizedUserId }, { $set: { passwordHash } });
    if (!result.matchedCount) {
      response.status(404).json({ message: "User not found." });
      return;
    }
    await database.collection<SessionRecord>("sessions").deleteMany({ userId: normalizedUserId });
    response.status(200).json({ message: "Password updated and the user was signed out." });
  } catch {
    databaseError(response);
  }
};

export const deleteManagedUser: RequestHandler = async (request, response) => {
  const targetUserId = request.params.userId;
  if (!isManagedUserId(targetUserId)) {
    response.status(400).json({ message: "Choose a valid user." });
    return;
  }
  try {
    const databaseContext = await requireAdmin(request, response);
    if (!databaseContext) return;
    const { database, ready } = databaseContext;
    await ready;
    const normalizedUserId = targetUserId.trim().toLowerCase();
    const result = await database.collection<UserRecord>("users").deleteOne({ userId: normalizedUserId });
    if (!result.deletedCount) {
      response.status(404).json({ message: "User not found." });
      return;
    }
    await database.collection<SessionRecord>("sessions").deleteMany({ userId: normalizedUserId });
    response.status(200).json({ message: "User deleted." });
  } catch {
    databaseError(response);
  }
};

export async function getAuthenticatedSession(request: Parameters<RequestHandler>[0]) {
  const token = readSessionToken(request);
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;
  const { database, ready } = getDatabase();
  await ready;
  const session = await database.collection<SessionRecord>("sessions").findOne({ tokenHash: hashToken(token), expiresAt: { $gt: new Date() } });
  if (!session) return null;
  if (session.userId === getAdminUserId() && session.role === "admin") return { userId: session.userId, role: "admin" as const, canEditClosingStock: true };
  const user = await database.collection<UserRecord>("users").findOne({ userId: session.userId });
  if (!user?.storeId) return null;
  return { userId: user.userId, role: normalizeUserRole(user.role), storeId: user.storeId, canEditClosingStock: user.canEditClosingStock !== false };
}

export const currentUser: RequestHandler = async (request, response) => {
  try {
    const session = await getAuthenticatedSession(request);
    if (!session) {
      clearSessionCookie(response);
      response.status(401).json({ message: "Not signed in." });
      return;
    }
    response.status(200).json(session);
  } catch {
    databaseError(response);
  }
};

export const logout: RequestHandler = async (request, response) => {
  const token = readSessionToken(request);
  if (token && /^[a-f0-9]{64}$/.test(token)) {
    try {
      const { database, ready } = getDatabase();
      await ready;
      await database.collection<SessionRecord>("sessions").deleteOne({ tokenHash: hashToken(token) });
    } catch {
      databaseError(response);
      return;
    }
  }
  clearSessionCookie(response);
  response.status(200).json({ message: "Signed out." });
};
