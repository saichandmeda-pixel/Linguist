
export type Language = 'telugu' | 'kannada' | 'hindi' | 'english' | 'malayalam' | 'marathi' | 'punjabi' | 'odia' | 'tamil';

export interface Subtitle {
  id: string;
  start: number; // in seconds
  end: number;   // in seconds
  text: string;
}

export interface SubtitleStyle {
  fontSize: number;
  color: string;
  backgroundColor: string;
  fontFamily: string;
  position: number; // percentage from bottom
}
