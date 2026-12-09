import { Fragment, useEffect, useState } from "react";
import type { FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { KeyRound, LoaderCircle, ShieldCheck, UserPlus, Users } from "lucide-react";
import InventoryLayout from "@/components/InventoryLayout";
import { TablePagination, usePagination } from "@/components/TablePagination";

type ManagedRole = "store" | "store_admin" | "account" | "co" | "admin";
type Store = { storeId: string; name: string };
type ManagedUser = { userId: string; role: ManagedRole; storeId: string; storeName: string; canEditClosingStock: boolean; createdAt: string };
type UserResponse = { userId?: string; role?: ManagedRole; storeId?: string; message?: string };

const inputClass = "h-11 w-full rounded-xl border border-white/[0.09] bg-[#020B1F] px-3 text-[12px] text-white/80 outline-none transition focus:border-[#2563EB]/60 focus:ring-4 focus:ring-[#2563EB]/[0.08]";
const labelClass = "mb-2 block text-[10px] font-semibold text-white/55";
const roleLabels: Record<ManagedRole, string> = { store: "Store", store_admin: "Store Admin", account: "Account", co: "CO", admin: "Administrator" };
const allWarehouses = "all";
const rowButtonClass = "inline-flex h-10 items-center gap-2 rounded-lg border border-white/[0.09] px-3 text-[10px] font-medium text-white/65 transition sm:h-9 hover:border-[#2563EB]/30 hover:text-[#2563EB] disabled:cursor-wait disabled:opacity-40";

export default function UserManagement() {
  const navigate = useNavigate();
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [stores, setStores] = useState<Store[]>([]);
  const [userId, setUserId] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<ManagedRole>("store");
  const [storeId, setStoreId] = useState("");
  const [saving, setSaving] = useState(false);
  const [savingUserId, setSavingUserId] = useState("");
  const [editingUserId, setEditingUserId] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [savingPasswordUserId, setSavingPasswordUserId] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    let active = true;
    async function loadUsers() {
      try {
        const [usersResponse, storesResponse] = await Promise.all([
          fetch("/api/auth/users", { credentials: "same-origin" }),
          fetch("/api/inventory/stores", { credentials: "same-origin" }),
        ]);
        if (usersResponse.status === 401 || storesResponse.status === 401) {
          navigate("/", { replace: true });
          return;
        }
        const [usersResult, storesResult] = await Promise.all([
          usersResponse.json() as Promise<ManagedUser[] | { message?: string }>,
          storesResponse.json() as Promise<Store[] | { message?: string }>,
        ]);
        if (!usersResponse.ok) throw new Error("message" in usersResult ? usersResult.message ?? "Couldn't load users." : "Couldn't load users.");
        if (!storesResponse.ok) throw new Error("message" in storesResult ? storesResult.message ?? "Couldn't load warehouses." : "Couldn't load warehouses.");
        if (active) {
          const loadedStores = storesResult as Store[];
          setUsers(usersResult as ManagedUser[]);
          setStores(loadedStores);
          setStoreId((current) => current || loadedStores[0]?.storeId || "");
        }
      } catch (loadError) {
        if (active) setError(loadError instanceof Error ? loadError.message : "Couldn't load user management.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadUsers();
    return () => { active = false; };
  }, [navigate]);

  async function createUser(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSuccess("");
    setSaving(true);
    try {
      const response = await fetch("/api/auth/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ userId, password, role, storeId }),
      });
      const result = await response.json() as UserResponse;
      if (response.status === 401) {
        navigate("/", { replace: true });
        return;
      }
      if (!response.ok) throw new Error(result.message ?? "Couldn't create user.");
      const selectedStore = stores.find((store) => store.storeId === result.storeId);
      const storeName = result.storeId === allWarehouses ? "All warehouses" : selectedStore?.name ?? "";
      setUsers((current) => [{
        userId: result.userId!,
        role: result.role!,
        storeId: result.storeId!,
        storeName,
        canEditClosingStock: true,
        createdAt: new Date().toISOString(),
      }, ...current]);
      setSuccess(`User ${result.userId} created. Share the initial password securely.`);
      setUserId("");
      setPassword("");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Couldn't create user.");
    } finally {
      setSaving(false);
    }
  }

  async function saveAccess(user: ManagedUser) {
    setError("");
    setSuccess("");
    setSavingUserId(user.userId);
    try {
      const response = await fetch(`/api/auth/users/${encodeURIComponent(user.userId)}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ role: user.role, storeId: user.storeId, canEditClosingStock: user.canEditClosingStock }),
      });
      const result = await response.json() as { message?: string };
      if (response.status === 401) {
        navigate("/", { replace: true });
        return;
      }
      if (!response.ok) throw new Error(result.message ?? "Couldn't update user access.");
      const storeName = storeNameFor(user.storeId);
      setUsers((current) => current.map((item) => item.userId === user.userId ? { ...item, storeName } : item));
      setSuccess(`Access updated for ${user.userId}.`);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Couldn't update user access.");
    } finally {
      setSavingUserId("");
    }
  }

  async function savePassword(event: FormEvent<HTMLFormElement>, user: ManagedUser) {
    event.preventDefault();
    setError("");
    setSuccess("");
    setSavingPasswordUserId(user.userId);
    try {
      const response = await fetch(`/api/auth/users/${encodeURIComponent(user.userId)}/password`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ password: newPassword }),
      });
      const result = await response.json() as { message?: string };
      if (response.status === 401) {
        navigate("/", { replace: true });
        return;
      }
      if (!response.ok) throw new Error(result.message ?? "Couldn't update password.");
      setSuccess(`${result.message ?? "Password updated."} Share the new password securely.`);
      setEditingUserId("");
      setNewPassword("");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Couldn't update password.");
    } finally {
      setSavingPasswordUserId("");
    }
  }

  function storeNameFor(storeId: string) {
    return storeId === allWarehouses ? "All warehouses" : stores.find((store) => store.storeId === storeId)?.name ?? "";
  }

  function nextStoreIdForRole(nextRole: ManagedRole, currentStoreId: string) {
    if (nextRole === "co" || nextRole === "admin") return allWarehouses;
    return currentStoreId === allWarehouses ? stores[0]?.storeId ?? "" : currentStoreId;
  }

  function changeRole(userId: string, nextRole: ManagedRole) {
    setUsers((current) => current.map((user) => {
      if (user.userId !== userId) return user;
      const storeId = nextStoreIdForRole(nextRole, user.storeId);
      return { ...user, role: nextRole, storeId, storeName: storeNameFor(storeId) };
    }));
  }

  function updateUser(userId: string, field: "storeId" | "canEditClosingStock", value: string | boolean) {
    setUsers((current) => current.map((user) => user.userId === userId ? { ...user, [field]: value } : user));
  }

  function startEditing(user: ManagedUser) {
    setError("");
    setSuccess("");
    setNewPassword("");
    setEditingUserId(editingUserId === user.userId ? "" : user.userId);
  }

  const { pagedItems, page, pageCount, pageSize, setPage, setPageSize, totalItems } = usePagination(users);

  return (
    <InventoryLayout>
      <section className="flex-1 px-4 py-7 sm:px-7 sm:py-9 lg:px-10">
        <div className="mb-7"><p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#2563EB]">Workspace access</p><h1 className="mt-2 font-sans text-[30px] font-semibold tracking-[-0.05em] sm:text-[36px]">User Management</h1><p className="mt-2 text-[12px] text-white/40">Create accounts and assign each user a role and one warehouse.</p></div>

        {error && <p role="alert" className="mb-4 rounded-xl border border-[#e58b7e]/20 bg-[#e58b7e]/[0.06] px-3.5 py-3 text-[11px] text-[#f0a297]">{error}</p>}
        {success && <p role="status" className="mb-4 rounded-xl border border-[#2563EB]/20 bg-[#2563EB]/[0.06] px-3.5 py-3 text-[11px] text-[#2563EB]">{success}</p>}

        <form onSubmit={createUser} className="mb-6 rounded-[16px] border border-white/[0.07] bg-[#020B1F] p-4 sm:p-5">
          <div className="mb-4 flex items-center gap-2.5"><span className="grid h-8 w-8 place-items-center rounded-lg bg-[#2563EB]/[0.08] text-[#2563EB]"><UserPlus size={15} /></span><div><h2 className="text-[12px] font-semibold">Create user</h2><p className="mt-1 text-[9px] text-white/35">User ID and initial password are used to sign in.</p></div></div>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div><label htmlFor="newUserId" className={labelClass}>User ID</label><input id="newUserId" required minLength={3} maxLength={40} pattern="[A-Za-z0-9._-]+" value={userId} onChange={(event) => setUserId(event.target.value)} className={inputClass} placeholder="e.g. store.ahmedabad" /></div>
            <div><label htmlFor="newUserPassword" className={labelClass}>Initial password</label><input id="newUserPassword" required type="password" minLength={8} maxLength={128} value={password} onChange={(event) => setPassword(event.target.value)} className={inputClass} placeholder="At least 8 characters" /></div>
            <div><label htmlFor="newUserRole" className={labelClass}>Role</label><select id="newUserRole" value={role} onChange={(event) => { const nextRole = event.target.value as ManagedRole; setRole(nextRole); setStoreId(nextStoreIdForRole(nextRole, storeId)); }} className={inputClass}>{Object.entries(roleLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></div>
            <div><label htmlFor="newUserStore" className={labelClass}>Warehouse</label><select id="newUserStore" required value={storeId} onChange={(event) => setStoreId(event.target.value)} disabled={!stores.length || role === "admin"} className={inputClass}><option value="" disabled>Select warehouse</option>{(role === "co" || role === "admin") && <option value={allWarehouses}>All warehouses</option>}{stores.map((store) => <option key={store.storeId} value={store.storeId}>{store.name}</option>)}</select></div>
          </div>
          <button type="submit" disabled={saving || !stores.length} className="mt-4 inline-flex h-10 items-center gap-2 rounded-xl bg-[#2563EB] px-4 text-[10px] font-semibold text-white transition hover:bg-[#2563EB]/90 disabled:cursor-wait disabled:opacity-50">{saving ? <LoaderCircle size={14} className="animate-spin" /> : <UserPlus size={14} />}Create user</button>
        </form>

        <section className="overflow-hidden rounded-[16px] border border-white/[0.07] bg-[#020B1F]">
          <div className="flex items-center gap-2.5 border-b border-white/[0.07] px-4 py-3.5 sm:px-5"><span className="grid h-8 w-8 place-items-center rounded-lg bg-[#2563EB]/[0.08] text-[#2563EB]"><Users size={15} /></span><div className="min-w-0"><h2 className="text-[12px] font-semibold">Workspace users</h2><p className="mt-1 text-[9px] text-white/35">Role, warehouse, and closing edit changes take effect on the user’s next request.</p></div><span className="ml-auto inline-flex items-center gap-1.5 rounded-full border border-white/[0.07] px-2.5 py-1 text-[9px] text-white/45"><ShieldCheck size={11} />{users.length} users</span></div>
          {loading ? <div className="flex min-h-[180px] items-center justify-center"><LoaderCircle size={19} className="animate-spin text-[#2563EB]" /></div> : users.length ? <><div className="divide-y divide-white/[0.07] md:hidden">{pagedItems.map((user) => <article key={user.userId} className="space-y-4 p-4"><div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="break-all text-[12px] font-semibold text-white/85">{user.userId}</p><p className="mt-1 text-[10px] text-white/40">Created {new Date(user.createdAt).toLocaleDateString()}</p></div><span className="max-w-[48%] break-words text-right text-[10px] text-white/50">{user.storeName}</span></div><div className="grid gap-3 sm:grid-cols-2"><label className={labelClass}>Role<select aria-label={`Role for ${user.userId}`} value={user.role} onChange={(event) => changeRole(user.userId, event.target.value as ManagedRole)} className={inputClass}>{Object.entries(roleLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label><label className={labelClass}>Warehouse<select aria-label={`Warehouse for ${user.userId}`} value={user.storeId} onChange={(event) => updateUser(user.userId, "storeId", event.target.value)} disabled={user.role === "admin"} className={`${inputClass} disabled:opacity-60`}>{(user.role === "co" || user.role === "admin") && <option value={allWarehouses}>All warehouses</option>}{stores.map((store) => <option key={store.storeId} value={store.storeId}>{store.name}</option>)}</select></label></div><div className="flex flex-wrap items-center justify-between gap-3"><div className="flex items-center gap-2.5"><span className="text-[10px] text-white/50">Closing edit</span><button type="button" role="switch" aria-checked={user.canEditClosingStock} aria-label={`Closing edit for ${user.userId}`} onClick={() => updateUser(user.userId, "canEditClosingStock", !user.canEditClosingStock)} className={`inline-flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40 ${user.canEditClosingStock ? "bg-[#2563EB]" : "bg-[#6A7D97]/50"}`}><span className={`block h-5 w-5 rounded-full bg-white shadow transition-transform ${user.canEditClosingStock ? "translate-x-5" : "translate-x-0"}`} /></button><span className={`text-[11px] font-semibold ${user.canEditClosingStock ? "text-[#2563EB]" : "text-[#6A7D97]"}`}>{user.canEditClosingStock ? "On" : "Off"}</span></div><div className="flex flex-wrap gap-2"><button type="button" disabled={savingUserId === user.userId} onClick={() => void saveAccess(user)} className={rowButtonClass}>{savingUserId === user.userId ? <LoaderCircle size={12} className="animate-spin" /> : null}Save access</button><button type="button" onClick={() => startEditing(user)} className={rowButtonClass}><KeyRound size={12} />Password</button></div></div>{editingUserId === user.userId && <form onSubmit={(event) => void savePassword(event, user)} className="flex flex-col gap-3 border-t border-white/[0.07] pt-4 sm:flex-row sm:items-end"><div className="min-w-0 flex-1"><label htmlFor={`mobile-password-${user.userId}`} className={labelClass}>New password</label><input id={`mobile-password-${user.userId}`} required type="password" minLength={8} maxLength={128} value={newPassword} onChange={(event) => setNewPassword(event.target.value)} className={inputClass} placeholder="At least 8 characters" /></div><div className="flex gap-2"><button type="submit" disabled={savingPasswordUserId === user.userId} className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-[#2563EB] px-4 text-[10px] font-semibold text-white transition hover:bg-[#2563EB]/90 disabled:cursor-wait disabled:opacity-50">{savingPasswordUserId === user.userId ? <LoaderCircle size={14} className="animate-spin" /> : <KeyRound size={14} />}Save password</button><button type="button" onClick={() => setEditingUserId("")} className="h-11 rounded-xl border border-white/[0.09] px-4 text-[10px] font-medium text-white/60 transition hover:bg-white/[0.04] hover:text-white">Cancel</button></div></form>}</article>)}</div><div className="hidden overflow-x-auto md:block"><table className="w-full min-w-[1000px] text-left"><thead><tr className="border-b border-white/[0.07] text-[9px] font-semibold uppercase tracking-[0.13em] text-white/35"><th className="px-4 py-3.5">User</th><th className="px-4 py-3.5">Role</th><th className="px-4 py-3.5">Warehouse</th><th className="px-4 py-3.5">Closing edit</th><th className="px-4 py-3.5">Created</th><th className="px-4 py-3.5">Action</th></tr></thead><tbody>{pagedItems.map((user) => <Fragment key={user.userId}><tr className="border-b border-white/[0.045] last:border-0"><td className="px-4 py-3.5"><p className="text-[11px] font-medium text-white/85">{user.userId}</p><p className="mt-1 text-[9px] text-white/35">{user.storeName}</p></td><td className="px-4 py-3.5"><select aria-label={`Role for ${user.userId}`} value={user.role} onChange={(event) => changeRole(user.userId, event.target.value as ManagedRole)} className="h-10 sm:h-9 rounded-lg border border-white/[0.09] bg-[#020B1F] px-2.5 text-[10px] text-white/75">{Object.entries(roleLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></td><td className="px-4 py-3.5"><select aria-label={`Warehouse for ${user.userId}`} value={user.storeId} onChange={(event) => updateUser(user.userId, "storeId", event.target.value)} disabled={user.role === "admin"} className="h-9 min-w-[180px] rounded-lg border border-white/[0.09] bg-[#020B1F] px-2.5 text-[10px] text-white/75">{(user.role === "co" || user.role === "admin") && <option value={allWarehouses}>All warehouses</option>}{stores.map((store) => <option key={store.storeId} value={store.storeId}>{store.name}</option>)}</select></td><td className="whitespace-nowrap px-4 py-3.5"><div className="flex items-center gap-2.5"><button type="button" role="switch" aria-checked={user.canEditClosingStock} aria-label={`Closing edit for ${user.userId}`} onClick={() => updateUser(user.userId, "canEditClosingStock", !user.canEditClosingStock)} className={`inline-flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40 ${user.canEditClosingStock ? "bg-[#2563EB]" : "bg-[#6A7D97]/50"}`}><span className={`block h-5 w-5 rounded-full bg-white shadow transition-transform ${user.canEditClosingStock ? "translate-x-5" : "translate-x-0"}`} /></button><span className={`text-[12px] font-semibold ${user.canEditClosingStock ? "text-[#2563EB]" : "text-[#6A7D97]"}`}>{user.canEditClosingStock ? "On" : "Off"}</span></div></td><td className="px-4 py-3.5 text-[10px] text-white/50">{new Date(user.createdAt).toLocaleDateString()}</td><td className="px-4 py-3.5"><div className="flex flex-wrap gap-2"><button type="button" disabled={savingUserId === user.userId} onClick={() => void saveAccess(user)} className={rowButtonClass}>{savingUserId === user.userId ? <LoaderCircle size={12} className="animate-spin" /> : null}Save access</button><button type="button" onClick={() => startEditing(user)} className={rowButtonClass}><KeyRound size={12} />Edit</button></div></td></tr>{editingUserId === user.userId && <tr className="border-b border-white/[0.045] bg-white/[0.015] last:border-0"><td colSpan={6} className="px-4 py-4"><form onSubmit={(event) => void savePassword(event, user)} className="flex flex-wrap items-end gap-3"><div><label htmlFor={`password-${user.userId}`} className={labelClass}>New password for {user.userId}</label><input id={`password-${user.userId}`} required type="password" minLength={8} maxLength={128} value={newPassword} onChange={(event) => setNewPassword(event.target.value)} className={`${inputClass} w-[280px]`} placeholder="At least 8 characters" /></div><button type="submit" disabled={savingPasswordUserId === user.userId} className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#2563EB] px-4 text-[10px] font-semibold text-white transition hover:bg-[#2563EB]/90 disabled:cursor-wait disabled:opacity-50">{savingPasswordUserId === user.userId ? <LoaderCircle size={14} className="animate-spin" /> : <KeyRound size={14} />}Save password</button><button type="button" onClick={() => setEditingUserId("")} className="h-11 rounded-xl border border-white/[0.09] px-4 text-[10px] font-medium text-white/60 transition hover:bg-white/[0.04] hover:text-white">Cancel</button></form></td></tr>}</Fragment>)}</tbody></table></div><TablePagination page={page} pageCount={pageCount} pageSize={pageSize} totalItems={totalItems} onPageChange={setPage} onPageSizeChange={setPageSize} /></> : <div className="flex min-h-[200px] flex-col items-center justify-center px-5 text-center"><Users size={20} className="mb-3 text-[#2563EB]" /><h2 className="text-[13px] font-semibold">No users yet</h2><p className="mt-2 text-[10px] text-white/40">Create an account and assign it a warehouse to get started.</p></div>}
        </section>
      </section>
    </InventoryLayout>
  );
}
