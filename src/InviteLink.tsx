import { useState } from 'react';
import { Platform, Text } from 'react-native';
import { useType } from './fonts';
import { radius, size, space as s, usePalette } from './theme';
import { Button, Label } from './ui';

export function InviteLink({ link }: { link: string }) {
  const [copied, setCopied] = useState(false);
  const c = usePalette(),
    f = useType();
  async function copy() {
    try {
      if (navigator.clipboard) await navigator.clipboard.writeText(link);
      else {
        const input = document.createElement('textarea');
        input.value = link;
        document.body.appendChild(input);
        try {
          input.select();
          input.setSelectionRange(0, link.length);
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
        {link}
      </Text>
      {Platform.OS === 'web' && (
        <Button primary label={copied ? 'Copied' : 'Copy link'} onPress={copy} />
      )}
      <Label kind="label" color={c.muted}>
        You can also press and hold the link to copy it.
      </Label>
    </>
  );
}
