/** What the message is about: a field to correct, or the button that failed. */
export type EntryError = {
  about: "name" | "code" | "play" | "join";
  message: string;
} | null;

export function EntryMessage({ error, id }: { error: EntryError; id: string }) {
  if (!error) return null;
  return (
    <p id={id} className="error-message" role="alert">
      {error.message}
    </p>
  );
}
