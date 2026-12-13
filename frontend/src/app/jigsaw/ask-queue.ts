/** how many are asked for at once: the rest wait */
const AT_ONCE = 3;

/** **Work asked once for each key**, a few at a time and not while the page is being drawn (the translations of pictures and tiles). One that fails is left: it is not asked again in this visit. */
export class AskQueue {
  private readonly asked = new Set<string>();
  private readonly waiting: (() => Promise<void>)[] = [];
  private running = 0;

  ask(key: string, job: () => Promise<void>): void {
    if (this.asked.has(key)) return;
    this.asked.add(key);
    this.waiting.push(job);
    setTimeout(() => this.next());
  }

  private next(): void {
    if (this.running >= AT_ONCE) return;
    const job = this.waiting.shift();
    if (!job) return;
    this.running++;
    void job()
      .catch(() => undefined)
      .finally(() => {
        this.running--;
        this.next();
      });
  }
}
