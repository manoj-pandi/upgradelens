// A special kind of error for scan problems that are safe to show the user,
// like "Repo not found" or "GitHub's rate limit was reached".
// It also carries the HTTP status code the API should answer with (404, 422, 429, 502...).
//
// Any error that is NOT a ScanError is a bug on our side, and the API turns it into a plain 500.
export class ScanError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message); // sets error.message
    this.name = "ScanError";
    this.status = status;
  }
}
