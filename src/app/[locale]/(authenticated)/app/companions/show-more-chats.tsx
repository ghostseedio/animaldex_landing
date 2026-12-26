/** Under a list of chats that has more: ten more of them on a tap (`chatListShown`). */
export default function ShowMoreChats({label, onClick, testId}: {label: string; onClick: () => void; testId: string}) {
    return (
        <button type="button" onClick={onClick} className="flex h-11 w-full items-center rounded-chip px-4 text-[15px] font-medium text-white/60 transition-colors hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary-300" data-testid={testId}>{label}</button>
    );
}
