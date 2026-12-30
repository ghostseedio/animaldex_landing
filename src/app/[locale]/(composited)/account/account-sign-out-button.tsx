"use client";

import {forgetTalkLetIn} from "@/lib/talk-let-in";
import {useRouter} from "next/navigation";

type AccountSignOutButtonProps = {
    label: string;
};

export default function AccountSignOutButton({label}: AccountSignOutButtonProps) {
    const router = useRouter();

    async function handleSignOut() {
        await fetch("/api/auth/logout", {method: "POST"});
        forgetTalkLetIn();
        router.push("/account");
        router.refresh();
    }

    return (
        <button
            type="button"
            onClick={handleSignOut}
            className="btn btn-second"
        >
            {label}
        </button>
    );
}
