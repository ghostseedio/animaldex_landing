/**
 * What each line of the Credit history says (`appCreditReasons` in the locale files), as iOS `CreditTransactionItem.humanLabel`
 * words it, and with a reason for the movements iOS calls "Bonus granted" or "Adjustment".
 */
export const CREDIT_REASON_WORDS_EN = {
    bought25: "Purchased 25 credits",
    bought100: "Purchased 100 credits",
    pro: "AnimalDex Pro",
    proCredits: "Monthly Pro Credits",
    purchase: "Purchase added",
    purchaseUndone: "Purchase refunded by the store",
    scan: "Scan",
    scanBack: "Scan credit returned",
    reanalysis: "Re-analysis",
    reanalysisBack: "Re-analysis credit returned",
    premium: "Unlocked deeper analysis",
    premiumBack: "Premium analysis credit returned",
    starter: "Starter credits",
    mission: "Mission reward",
    referral: "Referral reward",
    welcome: "Referral welcome reward",
    firstCapture: "First wild capture",
    holidayGift: "Holiday gift",
    waitGift: "Thank you for waiting",
    stuckGift: "Sorry about your stuck photos",
    team: "From the AnimalDex team",
    bonus: "Bonus granted",
    arkEarnings: "Earned in the Ark",
    hearts: "Hearts",
    upkeep: "Zoo upkeep",
    released: "Released to the wild",
    releasedBack: "Release credit returned",
    arkVoices: "Ark voices",
    arkVoicesBack: "Ark voices credit returned",
    arkMeeting: "Animals called together in the Ark",
    arkMeetingBack: "Ark meeting credit returned",
    chat: "Animal chat",
    chatBack: "Animal chat credit returned",
    speech: "Spoken reply",
    speechBack: "Spoken reply credit returned",
    gift: "Sent a Gift",
    giftBack: "Gift credit returned",
    debateWon: "Debate won",
    trial: "Animal Trial done",
    power: "Animal Power learned",
    fusedPower: "Fused Power learned",
    training: "Training reward",
    trained: "Trained {stat}",
    trainedStat: "Trained animal stat",
    trainedBack: "Stat boost credit returned",
    health: "Restored battle health",
    healthBack: "Battle health credit returned",
    fusion: "Power fusion",
    stake: "Battle stake escrow",
    stakeBack: "Battle stake returned",
    payout: "Battle payout",
    payoutUndone: "Battle payout taken back",
    cardOffer: "Offer for a card",
    cardOfferBack: "Card offer returned",
    cardSold: "Card offer accepted",
    packBought: "Bought a card pack",
    packSold: "Sold a card pack",
    guideBought: "Bought a Wildlife Guide",
    guideBack: "Wildlife Guide refunded",
    instagram: "Instagram import",
    instagramBack: "Instagram import credit returned",
    corrected: "Balance corrected",
    rules: "Taken back after a rules check",
    refund: "Refund",
    adjustment: "Adjustment",
    used: "Credits used",
    added: "Credits added",
    lastStanding: "Last one standing"
};

export type CreditReasonWords = typeof CREDIT_REASON_WORDS_EN;

/** The words of a locale file, English for any it lacks. */
export function creditReasonWords(raw: unknown): CreditReasonWords {
    const given = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
    return Object.fromEntries(Object.entries(CREDIT_REASON_WORDS_EN)
        .map(([key, english]) => [key, typeof given[key] === "string" && given[key] ? given[key] : english])) as CreditReasonWords;
}
