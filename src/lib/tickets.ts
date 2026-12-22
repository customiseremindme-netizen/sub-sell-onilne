export const TICKET_CATEGORIES = {
  delivery: "Something I bought is not working",
  payment: "Payment problem",
  refund: "Refund request",
  account: "My account",
  copyright: "Copyright or brand complaint",
  privacy: "Privacy or my data",
  other: "Something else",
} as const;
/** The usual problems with something bought. The choice becomes the subject of the message. */
export const ISSUES = ["It has not arrived yet", "The code or link does not work", "It worked, then stopped", "The plan or its length is wrong", "I gave the wrong number or email", "Something else with my order"] as const;
