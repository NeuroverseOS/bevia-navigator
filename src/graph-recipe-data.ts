export interface ColorGroup {
    query: string;
    color: {
        a: number;
        rgb: number;
    };
}
export interface GraphRecipe {
    key: string;
    label: string;
    desc: string;
    search?: string;
    groups: ColorGroup[];
    showOrphans?: boolean;
    needsFolder?: string;
    emptySays?: string;
    legend?: string[];
}
export const c = (rgb: number): {
    a: number;
    rgb: number;
} => ({ a: 1, rgb });
export const GRAPH_RECIPES: GraphRecipe[] = [
    {
        key: "everything",
        legend: ["Worldviews", "Continents", "Territories", "People", "Places", "Things"],
        label: "Everything",
        desc: "Your whole World: the worldviews, the continents each holds, the territories that hold your understandings, and the people, places and things named. On a large World it can take a moment to draw.",
        search: "tag:#worldview OR tag:#continent OR tag:#territory OR tag:#person OR tag:#place OR tag:#thing",
        groups: [
            { query: "tag:#worldview", color: c(0x9b59b6) },
            { query: "tag:#continent", color: c(0x1abc9c) },
            { query: "tag:#territory", color: c(0x3498db) },
            { query: "tag:#person", color: c(0xe05780) },
            { query: "tag:#place", color: c(0x2ecc71) },
            { query: "tag:#thing", color: c(0xe0a93b) },
        ],
    },
    {
        key: "bigpicture",
        legend: ["Worldviews", "Continents"],
        label: "Big picture",
        desc: "The big picture: the worldviews and the continents each one holds, linked.",
        search: "tag:#big-picture -tag:#front-page",
        groups: [
            { query: "tag:#worldview", color: c(0x9b59b6) },
            { query: "tag:#continent", color: c(0x1abc9c) },
        ],
    },
    {
        key: "people",
        legend: ["People"],
        label: "People",
        desc: "Every person named, with the sources that name them. People close together are named by the same sources.",
        search: "tag:#person OR tag:#names-person",
        showOrphans: false,
        groups: [{ query: "tag:#person", color: c(0xe05780) }],
    },
    {
        key: "places",
        legend: ["Places"],
        label: "Places",
        desc: "Every place named, with the sources that name them.",
        search: "tag:#place OR tag:#names-place",
        showOrphans: false,
        groups: [{ query: "tag:#place", color: c(0x2ecc71) }],
    },
    {
        key: "things",
        legend: ["Things named by the most sources"],
        label: "Things",
        desc: "The 300 things the most sources name, with the sources that name them.",
        search: "tag:#thing-several OR tag:#names-thing",
        showOrphans: false,
        groups: [{ query: "tag:#thing-several", color: c(0xe0a93b) }],
    },
    {
        key: "sources",
        legend: ["Where they came from", "Sources", "Themes they share"],
        label: "Sources",
        desc: "Every source — your notes, chats, files and feeds — gathered round the repository, folder or chat app it came from, with the themes they share. Sources close together work on the same theme.",
        search: "tag:#source OR tag:#concern OR tag:#source-place",
        showOrphans: true,
        groups: [
            { query: "tag:#source-place", color: c(0x2c3e50) },
            { query: "tag:#source", color: c(0xc0853b) },
            { query: "tag:#concern", color: c(0xd0d0d0) },
        ],
    },
    {
        key: "who",
        legend: ["Your thinking", "Your thinking with an AI", "Other people", "Not recorded", "Mixed"],
        label: "Who wrote it",
        desc: "Every source, coloured by who it came from: your thinking, your thinking with an AI, other people, not recorded, or mixed. Open a source to see its parts, such as 50% your thinking · 50% other people.",
        search: "tag:#who-mine OR tag:#who-mine-with-ai OR tag:#who-others OR tag:#who-not-recorded OR tag:#who-mixed",
        groups: [
            { query: "tag:#who-mine", color: c(0x027aff) },
            { query: "tag:#who-mine-with-ai", color: c(0xa882ff) },
            { query: "tag:#who-others", color: c(0xe9973f) },
            { query: "tag:#who-not-recorded", color: c(0x999999) },
            { query: "tag:#who-mixed", color: c(0x44cf6e) },
        ],
    },
    {
        key: "ideas",
        legend: ["Spark", "Hunch", "Exploring", "Testing", "Outcome", "Sources an Idea came from"],
        label: "Ideas",
        desc: "Your Ideas, coloured by how far each has come — spark, hunch, exploring, testing, outcome — with only the sources they came from.",
        search: 'path:"Bevia/2 Ideas" OR tag:#idea-source',
        showOrphans: false,
        needsFolder: "Bevia/2 Ideas/",
        emptySays: "No ideas yet in this World. Bevia writes them as it reads; this view shows them once there are some.",
        groups: [
            { query: "tag:#idea-spark", color: c(0xf1c40f) },
            { query: "tag:#idea-hunch", color: c(0xe67e22) },
            { query: "tag:#idea-exploring", color: c(0x3498db) },
            { query: "tag:#idea-testing", color: c(0x9b59b6) },
            { query: "tag:#idea-outcome", color: c(0x2ecc71) },
            { query: "tag:#idea-source", color: c(0xd0d0d0) },
        ],
    },
    {
        key: "concerns",
        label: "Concerns",
        legend: ["Concerns", "Their sources"],
        desc: "What your sources work on, as Bevia's judgment map groups them: each concern with the sources in it.",
        search: "tag:#concern OR tag:#concern-source",
        showOrphans: false,
        groups: [
            { query: "tag:#concern", color: c(0x16a085) },
            { query: "tag:#concern-source", color: c(0xd0d0d0) },
        ],
    },
    {
        key: "connections",
        label: "Connections",
        legend: ["Disagree", "Changed", "Emerging", "Same point", "Echoes", "Territories"],
        desc: "Which territories disagree, changed over time, build on, repeat or echo each other: each connection sits between the territories it joins, coloured by its kind.",
        search: 'path:"Bevia/World/Connections/Between territories" OR tag:#connection-territory',
        showOrphans: false,
        needsFolder: "Bevia/World/Connections/Between territories/",
        emptySays: "No connections between territories to show yet. Bevia writes them as it reads; if this notebook was written by an older Bevia app, update the app.",
        groups: [
            { query: 'path:"Bevia/World/Connections/Between territories/Disagree"', color: c(0xe74c3c) },
            { query: 'path:"Bevia/World/Connections/Between territories/Changed"', color: c(0xe67e22) },
            { query: 'path:"Bevia/World/Connections/Between territories/Emerging"', color: c(0x2ecc71) },
            { query: 'path:"Bevia/World/Connections/Between territories/Same point"', color: c(0x3498db) },
            { query: 'path:"Bevia/World/Connections/Between territories/Echoes"', color: c(0x9b59b6) },
            { query: "tag:#connection-territory", color: c(0x7f8c8d) },
        ],
    },
    {
        key: "patterns",
        legend: ["Shifted", "Emerging", "Unresolved", "Came back", "Keeps coming up", "Conflict", "People", "Sources"],
        label: "Patterns",
        desc: "What's moving in your World — the patterns What's moving lists, colored by kind, with the people and sources they tie to.",
        search: "tag:#moving",
        showOrphans: false,
        groups: [
            { query: "tag:#shifted", color: c(0x3498db) },
            { query: "tag:#emerging", color: c(0x2ecc71) },
            { query: "tag:#unresolved", color: c(0xe67e22) },
            { query: "tag:#came-back", color: c(0x9b59b6) },
            { query: "tag:#keeps-coming-up", color: c(0x1abc9c) },
            { query: "tag:#conflict", color: c(0xe74c3c) },
            { query: "tag:#person", color: c(0xe05780) },
            { query: "tag:#source", color: c(0xd0d0d0) },
        ],
    },
];
export const BUTTONS_BLOCK = "bevia-buttons";
