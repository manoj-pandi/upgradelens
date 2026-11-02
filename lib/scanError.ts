export class ScanError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ScanError";
    this.status = status;
  }
}
