export type NotePlatform = 'pc' | 'android' | 'ios' | 'web';

export interface Note {
  id: string;
  user_id: string | null;
  selected_text: string;
  source_title: string | null;
  source_url: string | null;
  platform: NotePlatform;
  created_at: string;
}
