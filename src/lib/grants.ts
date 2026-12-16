/**
 * Grant programs Lonca runs on testnet. A grant is paid in three milestones, so money follows
 * shipped work: a working first version, a testnet launch, then mainnet with a short report.
 */
export type GrantProgram = {
  slug: string; title: string; blurb: string; max: string; due: string; open: boolean;
  image: string; alt: string; tint: string;
};

export const MILESTONES = [
  { label: "First version works", share: 30 },
  { label: "Live on testnet", share: 30 },
  { label: "On mainnet, with a short report", share: 40 },
];

export const GRANTS: GrantProgram[] = [
  { slug: "builders", title: "Lonca builder grant", blurb: "For people building apps and tools on Stellar.", max: "2,500 USDC", due: "31 Jan 2027", open: true, image: "/grants/0.jpg", alt: "Stacked blocks next to the Lonca mascot", tint: "#0e5a2b" },
  { slug: "devtools", title: "Developer tools", blurb: "Testing, monitoring and SDK work for Soroban.", max: "1,500 USDC", due: "15 Feb 2027", open: true, image: "/grants/1.jpg", alt: "Lines of code next to the Lonca mascot", tint: "#14284a" },
  { slug: "content", title: "Content in your language", blurb: "Videos, guides and translations that explain Stellar in Turkish, Spanish or Portuguese.", max: "4,000 XLM", due: "10 Jan 2027", open: true, image: "/grants/2.jpg", alt: "A play button next to the Lonca mascot", tint: "#e8894a" },
  { slug: "meetups", title: "City meetups", blurb: "Stellar evenings at universities and in cities.", max: "2,000 XLM", due: "28 Feb 2027", open: true, image: "/grants/3.jpg", alt: "A group of Lonca mascots at a meetup", tint: "#9a3e66" },
  { slug: "bootcamp", title: "Soroban bootcamp", blurb: "Courses that teach new developers to write Soroban contracts.", max: "3,000 USDC", due: "Opens soon", open: false, image: "/grants/4.jpg", alt: "A slide next to the Lonca mascot", tint: "#5b4bc4" },
];
