import type { LunchCategory } from "@/lib/supabase/queries";

// Kid-facing visual language for the lunch builder and board. Emoji are the
// "hand-illustrated" tile art for now — characterful, zero-weight, and
// consistent across platforms kids use (iPad). Matching is by name keyword
// with a per-category fallback, so adult-added components get sensible art.

export const CATEGORY_META: Record<
  LunchCategory,
  { label: string; kidLabel: string; pickerLabel: string; emoji: string }
> = {
  protein: {
    label: "Protein",
    kidLabel: "Something strong",
    pickerLabel: "protein",
    emoji: "🍗",
  },
  carb: {
    label: "Carb / starch",
    kidLabel: "Something filling",
    pickerLabel: "carb",
    emoji: "🍞",
  },
  veggie: {
    label: "Veggie",
    kidLabel: "Something crunchy",
    pickerLabel: "veggie",
    emoji: "🥕",
  },
  fruit: {
    label: "Fruit",
    kidLabel: "Something sweet & fresh",
    pickerLabel: "fruit",
    emoji: "🍎",
  },
  dessert: {
    label: "Dessert",
    kidLabel: "A little treat",
    pickerLabel: "treat",
    emoji: "🍪",
  },
};

const KEYWORD_EMOJI: [RegExp, string][] = [
  [/chicken(?!.*meatball)/i, "🍗"],
  [/turkey slices|deli/i, "🥪"],
  [/meatball/i, "🧆"],
  [/ham/i, "🍖"],
  [/cheese/i, "🧀"],
  [/egg/i, "🥚"],
  [/hummus/i, "🥣"],
  [/sunflower/i, "🌻"],
  [/yogurt tube/i, "🍦"],
  [/yogurt/i, "🥛"],
  [/tuna|fish/i, "🐟"],
  [/edamame/i, "🫛"],
  [/bean/i, "🫘"],
  [/tortilla|wrap/i, "🌯"],
  [/cracker(?!.*animal)/i, "🍘"],
  [/animal cracker/i, "🦁"],
  [/pita|flatbread/i, "🫓"],
  [/pasta/i, "🍝"],
  [/rice/i, "🍙"],
  [/bagel/i, "🥯"],
  [/pretzel/i, "🥨"],
  [/roll|croissant/i, "🥐"],
  [/granola bar/i, "🍫"],
  [/granola/i, "🌾"],
  [/bread|sandwich/i, "🍞"],
  [/carrot/i, "🥕"],
  [/cucumber/i, "🥒"],
  [/tomato/i, "🍅"],
  [/pepper/i, "🫑"],
  [/pea/i, "🫛"],
  [/celery/i, "🥬"],
  [/broccoli/i, "🥦"],
  [/corn/i, "🌽"],
  [/avocado/i, "🥑"],
  [/apple ?sauce/i, "🍏"],
  [/apple/i, "🍎"],
  [/grape/i, "🍇"],
  [/banana/i, "🍌"],
  [/strawberr/i, "🍓"],
  [/blueberr/i, "🫐"],
  [/clementine|orange|mandarin/i, "🍊"],
  [/melon/i, "🍈"],
  [/pineapple/i, "🍍"],
  [/raisin|dried/i, "🍇"],
  [/cookie/i, "🍪"],
  [/fruit snack|leather|gummy/i, "🍬"],
  [/brownie|chocolate/i, "🍫"],
  [/pudding/i, "🍮"],
  [/muffin|cupcake/i, "🧁"],
];

export function foodEmoji(name: string, category: LunchCategory): string {
  for (const [pattern, emoji] of KEYWORD_EMOJI) {
    if (pattern.test(name)) return emoji;
  }
  return CATEGORY_META[category].emoji;
}

export const WEEKDAY_LABELS: Record<string, { short: string; long: string }> = {
  mon: { short: "Mon", long: "Monday" },
  tue: { short: "Tue", long: "Tuesday" },
  wed: { short: "Wed", long: "Wednesday" },
  thu: { short: "Thu", long: "Thursday" },
  fri: { short: "Fri", long: "Friday" },
  sat: { short: "Sat", long: "Saturday" },
  sun: { short: "Sun", long: "Sunday" },
};
