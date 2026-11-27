import { TextStreamer } from '@huggingface/transformers';

/** TextStreamer normally holds the last word until whitespace or EOS. JSON
 * has no such boundary, so flush a closing brace to the response parser. */
export default class CommitStreamer extends TextStreamer {
  override put(tokens: bigint[][]) {
    super.put(tokens);
    if (!this.token_cache.length || !this.tokenizer.decode(tokens[0], this.decode_kwargs).includes('}')) return;
    const text = this.tokenizer.decode(this.token_cache, this.decode_kwargs);
    if (!text.trimEnd().endsWith('}') || text.length <= this.print_len) return;
    const remaining = text.slice(this.print_len);
    this.print_len = text.length;
    this.on_finalized_text(remaining, false);
  }
}
