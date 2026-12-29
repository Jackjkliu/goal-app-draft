import { useState } from 'react';
import { Platform, Text } from 'react-native';
import { useType } from './fonts';
import { radius, size, space as s, usePalette } from './theme';
import { Button, Label } from './ui';

// With a message, the whole message is what gets sent.
export function InviteLink({
  link,
  message,
  label = message ? 'Copy message' : 'Copy link',
}: {
  link: string;
  message?: string;
  label?: string;
}) {
  const text = message ?? link;
  const [copied, setCopied] = useState(false);
  const c = usePalette(),
    f = useType();
  async function copy() {
    try {
      if (navigator.clipboard) await navigator.clipboard.writeText(text);
      else {
        const input = document.createElement('textarea');
        input.value = text;
        document.body.appendChild(input);
        try {
          input.select();
          input.setSelectionRange(0, text.length);
          if (!document.execCommand('copy')) return;
        } finally {
          input.remove();
        }
      }
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }
  // The share sheet needs https. Plain http previews open Messages instead.
  async function send() {
    if (!navigator.share) {
      location.href = 'sms:?&body=' + encodeURIComponent(text);
      return;
    }
    try {
      await navigator.share({ text });
    } catch {
      // Closing the share sheet lands here too, and the message is still on screen.
    }
  }
  const canSend = Platform.OS === 'web' && !!message && (!!navigator.share || /iPhone/.test(navigator.userAgent));
  return (
    <>
      <Text
        selectable
        style={{
          color: c.text,
          fontFamily: f.sans,
          fontSize: size.body,
          backgroundColor: c.surface,
          padding: s.lg,
          borderRadius: radius.input,
        }}
      >
        {text}
      </Text>
      {Platform.OS === 'web' && (
        <>
          {canSend && <Button primary label="Send invite" onPress={send} />}
          <Button
            primary={!canSend}
            label={copied ? 'Copied' : label}
            onPress={copy}
          />
        </>
      )}
      <Label kind="label" color={c.muted}>
        You can also press and hold the text to copy it.
      </Label>
    </>
  );
}
