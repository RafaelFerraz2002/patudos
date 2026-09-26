import { perMinute } from '../common/throttle.js';

/** Per-user write limits for posts and comments (per minute). */
export const PostsThrottle = () => perMinute('THROTTLE_POSTS_LIMIT', 20);
export const CommentsThrottle = () => perMinute('THROTTLE_COMMENTS_LIMIT', 30);
