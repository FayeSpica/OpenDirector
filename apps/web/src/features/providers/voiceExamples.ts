export const actions = [
  "create_note",
  "create_video",
  "select_left",
  "select_right",
  "select_video",
  "move_left",
  "move_right",
  "move_down",
  "fit",
] as const;
export type Action = (typeof actions)[number];
