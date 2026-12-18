import {withAdminGate} from "@/app/admin/_components/admin-auth-gate";
import AdminArkEventsClient from "@/app/admin/ark-events/admin-ark-events-client";

export default async function AdminArkEventsPage() {
    return withAdminGate(<AdminArkEventsClient />);
}

export const dynamic = "force-dynamic";
