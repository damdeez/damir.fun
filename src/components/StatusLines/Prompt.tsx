// Shell prompt shared by the terminal window and the islands rendered inside it.
function Prompt() {
  return (
    <span className="terminal-prompt" aria-hidden="true">
      <span className="terminal-prompt-user">damir@fun</span>
      <span className="terminal-prompt-path">:~/activities</span>
      <span className="terminal-prompt-symbol">$</span>
    </span>
  );
}

export default Prompt;
