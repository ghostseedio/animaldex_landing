import {withAdminGate} from "@/app/admin/_components/admin-auth-gate";
import AdminMerchClient from "@/app/admin/merch/admin-merch-client";

export default async function AdminMerchPage() {
    return withAdminGate(<AdminMerchClient />);
}

export const dynamic = "force-dynamic";
