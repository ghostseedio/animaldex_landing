import ExplorePage from "@/app/[locale]/(authenticated)/app/explore/page";

/**
 * The app opens on Discover (3.4 Companions D1/C1, the owner 2026-12-08: Discover had the most repeat use): the feed,
 * full screen, as /app/explore draws it (`?view=collectors` lands on Collectors there and here). Talk, the app's first
 * tab from 2026-11-06, is /app/companions now.
 */
export default ExplorePage;
export {generateMetadata} from "@/app/[locale]/(authenticated)/app/explore/page";
