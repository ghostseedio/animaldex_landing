import type {ComponentType} from "react";
import {
    CameraIcon,
    HandshakeIcon,
    LifeBuoyIcon,
    MegaphoneIcon,
    MessageCircleIcon,
    NewspaperIcon
} from "@/app/[locale]/_components/icons";

export type ContactRouteId = "support" | "partnerships" | "sponsors" | "creators" | "press" | "general";

export const contactRouteIcons: Record<ContactRouteId, ComponentType<{className?: string; size?: number}>> = {
    support: LifeBuoyIcon,
    partnerships: HandshakeIcon,
    sponsors: MegaphoneIcon,
    creators: CameraIcon,
    press: NewspaperIcon,
    general: MessageCircleIcon
};
