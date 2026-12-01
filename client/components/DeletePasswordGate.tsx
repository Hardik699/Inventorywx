import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

const DELETE_PASSWORD = "123";

type PendingDelete = { message: string; resolve: (confirmed: boolean) => void };

let pendingDelete: PendingDelete | null = null;
const listeners = new Set<() => void>();

function notify() {
  listeners.forEach((listener) => listener());
}

export function confirmWithPassword(message: string) {
  return new Promise<boolean>((resolve) => {
    pendingDelete?.resolve(false);
    pendingDelete = { message, resolve };
    notify();
  });
}

function settle(confirmed: boolean) {
  const current = pendingDelete;
  pendingDelete = null;
  current?.resolve(confirmed);
  notify();
}

export function DeletePasswordGate() {
  const [pending, setPending] = useState<PendingDelete | null>(pendingDelete);
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    const sync = () => {
      setPending(pendingDelete);
      setPassword("");
      setError("");
    };
    listeners.add(sync);
    return () => {
      listeners.delete(sync);
    };
  }, []);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (password !== DELETE_PASSWORD) {
      setError("Incorrect password. Nothing was deleted.");
      return;
    }
    settle(true);
  }

  return (
    <Dialog open={pending !== null} onOpenChange={(open) => { if (!open) settle(false); }}>
      <DialogContent className="w-[calc(100%_-_2rem)] border-white/[0.08] bg-[#020B1F] text-[#F1F5F9] sm:max-w-md">
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader>
            <DialogTitle className="text-[15px] font-semibold">Enter delete password</DialogTitle>
            <DialogDescription className="text-[12px] leading-5 text-white/50">{pending?.message}</DialogDescription>
          </DialogHeader>
          <Input
            type="password"
            autoFocus
            autoComplete="off"
            aria-label="Delete password"
            placeholder="Password"
            value={password}
            onChange={(event) => {
              setPassword(event.target.value);
              setError("");
            }}
            className="h-11 border-white/[0.09] bg-[#020B1F] text-[13px] text-[#F1F5F9]"
          />
          {error && <p role="alert" className="text-[11px] text-[#f0a297]">{error}</p>}
          <DialogFooter className="gap-2 sm:gap-2">
            <Button type="button" variant="outline" onClick={() => settle(false)} className="h-11 rounded-xl border-white/[0.09] bg-transparent px-5 text-[11px] font-semibold text-white/75 hover:bg-white/[0.04] hover:text-white">
              Cancel
            </Button>
            <Button type="submit" className="h-11 rounded-xl bg-[#e58b7e] px-5 text-[11px] font-semibold text-[#020B1F] hover:bg-[#e58b7e]/90">
              Delete
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
