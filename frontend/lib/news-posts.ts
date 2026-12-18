type NewsPost = {
  slug: string;
  category: string;
  trending?: boolean;
  title: string;
  summary: string;
  sections: { heading: string; body: string }[];
  sources?: { label: string; href: string }[];
};

/** Stories to feature first: trending ones, then the newest. */
export function popularNews(limit = 3) {
  return [...newsPosts.filter(post => post.trending), ...newsPosts.filter(post => !post.trending)].slice(0, limit);
}

export const newsPosts: NewsPost[] = [
  {
    slug: 'toyota-hyundai-european-ev-proposal',
    category: 'Global EV policy',
    trending: true,
    title: 'Why Europe’s EV manufacturing proposal matters to Toyota and Hyundai',
    summary: 'The EU is weighing where cars and their components are made when deciding which models qualify for certain incentives.',
    sections: [
      { heading: 'What Brussels is proposing', body: 'The European Commission’s proposed Industrial Accelerator Act would tie certain public support and regulatory benefits to where a vehicle and its components are made. Alongside the EU’s automotive proposals, these conditions would affect eligibility for incentives for small, affordable electric cars and measures to electrify company fleets.' },
      { heading: 'Why Toyota and Hyundai are in focus', body: 'Both groups sell vehicles in Europe and import some of their models. If the proposal moves forward, where a model is assembled and where its components come from could influence its eligibility for specific benefits. That gives manufacturers another reason to weigh European production and sourcing when deciding which models to sell there.' },
      { heading: 'What to watch from Pakistan', body: 'The proposed conditions apply to specified European incentives. For buyers in Pakistan, any effect would depend on manufacturers’ decisions about production and which models they offer locally. Look for Pakistan-specific announcements on launches, trims, warranties and pricing before drawing conclusions from European policy.' },
    ],
    sources: [
      { label: 'PakWheels coverage', href: 'https://www.pakwheels.com/blog/toyota-and-hyundai-face-pressure-under-new-eu-ev-rules/' },
      { label: 'European Commission proposal', href: 'https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=COM%3A2026%3A100%3AFIN' },
    ],
  },
  {
    slug: 'pakistan-new-energy-vehicles-policy',
    category: 'Policy',
    title: 'What Pakistan’s EV policy means for drivers',
    summary: 'A look at the 2030 sales target and what matters when you buy an EV today.',
    sections: [
      { heading: 'What the policy sets out', body: 'Pakistan’s New Energy Vehicles Policy 2025–30 sets a target for electric vehicles to account for 30% of new vehicle sales by 2030.' },
      { heading: 'What to check before buying', body: 'Ask the dealer which connector the vehicle uses, where it can be serviced, and what the battery warranty covers in Pakistan. For an imported model, check the exact trim and charging inlet in person. A specification sheet for the same model sold in another market may describe different equipment.' },
      { heading: 'What to verify separately', body: 'If a seller mentions a subsidy or financing offer, confirm its eligibility rules, application dates and availability through the administering agency. Compare the amount you would actually pay with and without the offer.' },
    ],
    sources: [{ label: 'Government of Pakistan policy launch', href: 'https://pid.gov.pk/site/press_detail/29435' }],
  },
  {
    slug: 'public-ev-charging-pakistan',
    category: 'Charging',
    title: 'Your first public charging stop in Pakistan',
    summary: 'Check the connector, tariff and opening hours before you set out.',
    sections: [
      { heading: 'Match your vehicle to the charger', body: 'Look up your car’s charging inlet in its manual. When comparing listings, confirm the connector type and whether it is AC or DC. Charger power is listed in kilowatts, and the maximum your car accepts can be lower than the charger’s listed output.' },
      { heading: 'Check what you will pay', body: 'A tariff in PKR per kWh is the price per unit of energy. Multiply it by the energy you expect to buy for a rough estimate. Check separately for booking, parking or waiting charges and confirm whether the location accepts walk-ins.' },
      { heading: 'Check access on the day', body: 'Confirm the listed hours and recent port status before leaving. For a private host, follow the reservation instructions to get the exact address and access details.' },
    ],
  },
  {
    slug: 'electric-motorcycle-pakistan',
    category: 'Ownership',
    title: 'Choosing an electric motorcycle for a daily commute',
    summary: 'Compare usable range, battery support and charging access for your own route.',
    sections: [
      { heading: 'Start with your actual route', body: 'Write down the round-trip distance on a typical day, including errands and detours. Ask for test-ride conditions behind the quoted range. Rider weight, speed, hills and carrying a passenger affect how far a bike can travel.' },
      { heading: 'Decide where it will charge', body: 'If you park on the street or share a garage, ask how you would charge on an ordinary night. For a removable battery, check its weight and where the manufacturer allows it to be charged. With a fixed battery, verify that you have reliable access to a suitable charging point.' },
      { heading: 'Ask about parts and warranty', body: 'Find out who handles service in your city, how long common parts take to arrive, and whether the warranty covers battery capacity loss. Ask the seller for the price and availability of a replacement battery before comparing purchase prices.' },
    ],
  },
  {
    slug: 'ev-road-trip-lahore-islamabad',
    category: 'Trip planning',
    title: 'Planning an EV trip from Lahore to Islamabad',
    summary: 'Build a charging plan for the drive and a backup if your intended stop is unavailable.',
    sections: [
      { heading: 'Work from recent motorway efficiency', body: 'Use your car’s recent highway consumption to estimate how much energy each leg will take. Leave extra battery capacity for higher speeds, cabin cooling and diversions. If you have only driven in the city, plan a shorter first leg until you know how the car behaves on the motorway.' },
      { heading: 'Confirm a primary stop and a backup', body: 'Before leaving, check the connector, opening hours and access for each stop. Confirm which side of the motorway you can reach from your direction of travel. Check with the operator for current access and availability.' },
      { heading: 'Plan the return as well', body: 'Find out whether you can charge at your destination and whether you need permission or a booking. Keep the station contact details and a backup location handy so you can change plans before your remaining range becomes tight.' },
    ],
  },
  {
    slug: 'ev-charging-and-battery-swapping-pakistan',
    category: 'Infrastructure',
    title: 'Plug-in charging and battery swapping in Pakistan',
    summary: 'How the two options differ and what to verify before relying on either.',
    sections: [
      { heading: 'Two ways to get back on the road', body: 'With plug-in charging, your vehicle stays connected while energy is added to its battery. With swapping, a station exchanges a compatible battery for a charged one. Pakistan’s NEECA has published regulations that cover both EV charging and battery-swapping stations.' },
      { heading: 'Compatibility comes first', body: 'Ask whether the operator supports your exact vehicle and battery model. Ask the operator to confirm eligibility before relying on the service. Check the station’s operating area, opening hours, subscription terms and rules if the battery is damaged.' },
      { heading: 'Compare the cost on a typical week', body: 'For plug-in charging, estimate how many kWh you would buy. For swapping, include the price per exchange, any subscription, and the time or distance needed to reach the station. Use your expected weekly travel so both estimates cover the same usage.' },
    ],
    sources: [{ label: 'NEECA charging and battery-swapping regulations', href: 'https://neeca.gov.pk/Detail/M2Q0NzFiNzEtZjQzYi00MzY0LTk1YzktNDc5MmRiNTc0Yjcx' }],
  },
];
