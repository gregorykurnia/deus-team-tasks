import { useLayoutEffect, useRef, useState } from "react";
import type { CompanyCreateAttempt } from "@/lib/companyCreate";
import type { CompanyPatch } from "@/lib/companyEdit";
import { addCompany } from "@/lib/companyWrites";

// Each form owns its in-flight write and can retry the same draft without allocating a second company.
export function useCompanyCreation() {
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  const mounted = useRef(false);
  const previous = useRef<{ draft: string; attempt: CompanyCreateAttempt } | null>(null);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  async function save(data: CompanyPatch, knownMaxId: number, name?: string): Promise<number | undefined> {
    if (locked.current || !mounted.current) return;
    locked.current = true;
    setBusy(true);
    const draft = JSON.stringify([data, name]);
    if (previous.current?.draft !== draft) previous.current = { draft, attempt: {} };
    try {
      const id = await addCompany(data, knownMaxId, name, previous.current.attempt);
      previous.current = null;
      if (mounted.current) return id;
    } catch (error) {
      if (mounted.current) throw error;
    } finally {
      locked.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  return { busy, save };
}
