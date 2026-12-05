// Ships: world seaborne trade from IMF PortWatch (satellite AIS turned into port calls and cargo
// estimates by the IMF and University of Oxford). No key.
//   Big figure + sparkline: cargo unloaded a day across 2,000+ ports, in million tonnes, 60 days.
//   Detail: the same days split by ship type, plus daily transits through the 28 chokepoints.
// PortWatch publishes with a lag of about a week; the tile's date says which day it shows.

import { getJson, round, type Source } from "../lib";

const BASE = "https://services9.arcgis.com/weJ1QsnbMYJlCHdG/arcgis/rest/services";

const sum = (field: string, out = field) => ({ statisticType: "sum", onStatisticField: field, outStatisticFieldName: out });
const count = (field: string, out: string) => ({ statisticType: "count", onStatisticField: field, outStatisticFieldName: out });

type Attrs = Record<string, number | string>;

/** Server-side daily totals for one PortWatch table since a date, oldest first. */
async function daily(table: string, stats: object[], since: string): Promise<Attrs[]> {
  const params = new URLSearchParams({
    where: `date >= DATE '${since}'`,
    groupByFieldsForStatistics: "date",
    orderByFields: "date",
    outStatistics: JSON.stringify(stats),
    f: "json",
  });
  const r = await getJson<{ features?: { attributes: Attrs }[]; error?: { message: string } }>(
    `${BASE}/${table}/FeatureServer/0/query?${params}`,
  );
  if (r.error) throw new Error(`PortWatch ${table}: ${r.error.message}`);
  return (r.features ?? [])
    .map(({ attributes: a }) => ({
      ...a,
      date: typeof a.date === "number" ? new Date(a.date).toISOString().slice(0, 10) : String(a.date).slice(0, 10),
    }))
    .sort((a, b) => String(a.date).localeCompare(String(b.date)));
}

/** The newest day can be half-loaded: keep days that cover as many ports/chokepoints as the fullest. */
function complete(days: Attrs[]): Attrs[] {
  const full = Math.max(...days.map((d) => Number(d.n)));
  return days.filter((d) => Number(d.n) === full);
}

const mt = (t: number | string) => round(Number(t) / 1e6, 1);

export const ships: Source = {
  name: "ships",
  async collect() {
    const since = new Date(Date.now() - 80 * 864e5).toISOString().slice(0, 10);
    const [ports, chokes] = await Promise.all([
      daily(
        "Daily_Ports_Data",
        [
          sum("import"),
          sum("export"),
          sum("portcalls"),
          sum("import_tanker", "tanker"),
          sum("import_container", "container"),
          sum("import_dry_bulk", "dry_bulk"),
          count("portcalls", "n"),
        ],
        since,
      ),
      daily("Daily_Chokepoints_Data", [sum("n_total", "transits"), sum("capacity", "tonnes"), count("n_total", "n")], since),
    ]);

    const days = complete(ports).slice(-60);
    if (days.length < 30) throw new Error(`PortWatch: only ${days.length} complete days of port data`);
    const latest = days[days.length - 1];
    const prior = days.slice(-29, -1).map((d) => Number(d.import));
    const avg28 = prior.reduce((s, x) => s + x, 0) / prior.length;
    const day = new Date(`${latest.date}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

    return {
      asof: String(latest.date),
      tile: {
        value: `${mt(latest.import)}m t`,
        caption: `cargo unloaded worldwide, ${day}`,
        title: `Seaborne cargo unloaded a day, ${latest.n} ports, 60 days`,
        chart: ["line", days.map((d) => mt(d.import))],
      },
      detail: {
        note: "IMF PortWatch estimates from satellite AIS; tonnes are metric. import = unloaded, export = loaded",
        ports: Number(latest.n),
        vs28dayAverage: round((Number(latest.import) / avg28 - 1) * 100, 1),
        days: days.map((d) => ({
          date: d.date,
          unloadedMt: mt(d.import),
          loadedMt: mt(d.export),
          portCalls: Number(d.portcalls),
          tankerMt: mt(d.tanker),
          containerMt: mt(d.container),
          dryBulkMt: mt(d.dry_bulk),
        })),
        chokepoints: complete(chokes)
          .slice(-60)
          .map((d) => ({ date: d.date, transits: Number(d.transits), capacityMt: mt(d.tonnes), chokepoints: Number(d.n) })),
      },
    };
  },
};
