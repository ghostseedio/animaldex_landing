import {withAdminGate} from "@/app/admin/_components/admin-auth-gate";
import AdminChangedPagesClient from "@/app/admin/changed-pages/admin-changed-pages-client";

export default async function AdminChangedPagesPage() {
    return withAdminGate(<AdminChangedPagesClient />);
}

export const dynamic = "force-dynamic";
