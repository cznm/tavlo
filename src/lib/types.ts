export type PrivacyLevel = 'everyone' | 'following' | 'close_friends' | 'nobody';
export type Audience = 'everyone' | 'close_friends';
export type FollowStatus = 'pending' | 'accepted';
export type ChatThemeId = 'classic' | 'midnight' | 'emerald' | 'plum' | 'sunset' | 'grid';
export type VerificationType = 'staff' | 'creator' | 'paid' | 'official';

export interface Profile {
  id: string;
  username: string;
  display_name: string;
  bio: string;
  avatar_url: string | null;
  avatar_path: string | null;
  avatar_color: string;
  is_private: boolean;
  is_verified: boolean;
  verification_type: VerificationType | null;
  dm_privacy: PrivacyLevel;
  call_privacy: PrivacyLevel;
  created_at: string;
}

export const PROFILE_SELECT =
  'id, username, display_name, bio, avatar_url, avatar_path, avatar_color, is_private, is_verified, verification_type, dm_privacy, call_privacy, created_at';

export interface PostRow {
  id: string;
  user_id: string;
  content: string;
  image_url: string | null;
  image_path: string | null;
  audience: Audience;
  created_at: string;
  profiles: Profile;
  likes: { user_id: string }[];
  replies: { id: string }[];
}

export interface PostItem {
  id: string;
  user_id: string;
  content: string;
  image_url: string | null;
  image_path: string | null;
  audience: Audience;
  created_at: string;
  author: Profile;
  like_count: number;
  reply_count: number;
  liked_by_me: boolean;
}

export interface ReplyItem {
  id: string;
  post_id: string;
  user_id: string;
  content: string;
  created_at: string;
  author: Profile;
}

export interface NoteItem {
  id: string;
  user_id: string;
  content: string;
  audience: Audience;
  created_at: string;
  expires_at: string;
  author: Profile;
}

export interface FollowRequestItem {
  id: string;
  follower_id: string;
  following_id: string;
  status: FollowStatus;
  created_at: string;
  follower: Profile;
}

export interface MessageItem {
  id: string;
  conversation_id: string;
  sender_id: string;
  content: string;
  audio_url: string | null;
  audio_path: string | null;
  audio_duration_sec: number | null;
  reply_to_message_id: string | null;
  edited_at: string | null;
  created_at: string;
  delivered_at: string | null;
  read_at: string | null;
}

export interface MessageReaction {
  id: string;
  message_id: string;
  user_id: string;
  emoji: string;
  created_at: string;
}

export interface ConversationNickname {
  id: string;
  conversation_id: string;
  target_user_id: string;
  nickname: string;
  updated_by: string;
  updated_at: string;
}

export interface ConversationPreview {
  id: string;
  other_user: Profile;
  other_nickname: string | null;
  last_message: {
    content: string;
    audio_url: string | null;
    sender_id: string;
    created_at: string;
  } | null;
  updated_at: string;
}
