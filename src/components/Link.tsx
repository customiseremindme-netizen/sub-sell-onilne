import NextLink from "next/link";
import type { ComponentProps } from "react";

// By default Next.js loads every link on screen in advance. One home page visit then makes about 30 requests,
// and Hostinger's network answers "429 Too Many Requests" to a customer who opens a few pages.
export default function Link(props: ComponentProps<typeof NextLink>) {
  return <NextLink prefetch={false} {...props} />;
}
