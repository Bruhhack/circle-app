export interface Profile {
  id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  bio: string;
  lat: number | null;
  lng: number | null;
  location_name: string;
  location_updated_at: string | null;
  created_at: string;
}

export interface Friendship {
  id: string;
  requester_id: string;
  addressee_id: string;
  status: 'pending' | 'accepted';
  created_at: string;
}

export interface Story {
  id: string;
  author_id: string;
  media_url: string;
  caption: string;
  created_at: string;
  expires_at: string;
  author?: Profile;
  view_count?: number;
  viewed_by_me?: boolean;
  viewers?: Profile[];
}

export interface StoryView {
  story_id: string;
  viewer_id: string;
  viewed_at: string;
  viewer?: Profile;
}

export interface Community {
  id: string;
  creator_id: string;
  name: string;
  description: string;
  category: string;
  lat: number | null;
  lng: number | null;
  location_name: string;
  cover_url: string | null;
  pinned_post_id: string | null;
  created_at: string;
  member_count?: number;
  is_member?: boolean;
  distance_km?: number | null;
}

export interface CommunityEvent {
  id: string;
  community_id: string;
  creator_id: string;
  title: string;
  description: string;
  location_name: string;
  starts_at: string;
  created_at: string;
  community?: Community;
  creator?: Profile;
  rsvp_count?: number;
  rsvped_by_me?: boolean;
}

export interface Post {
  id: string;
  author_id: string;
  community_id: string | null;
  image_url: string;
  media_type: 'image' | 'video';
  caption: string;
  lat: number | null;
  lng: number | null;
  location_name: string;
  created_at: string;
  author?: Profile;
  community?: Community | null;
  like_count?: number;
  comment_count?: number;
  liked_by_me?: boolean;
  distance_km?: number | null;
}

export interface PostComment {
  id: string;
  post_id: string;
  author_id: string;
  content: string;
  created_at: string;
  author?: Profile;
}

export interface DMMessage {
  id: string;
  sender_id: string;
  recipient_id: string;
  content: string;
  post_id: string | null;
  media_url: string | null;
  media_type: 'image' | 'audio' | null;
  is_read: boolean;
  created_at: string;
  post?: Post | null;
}

export type AppTab = 'feed' | 'nearby' | 'communities' | 'dms';
