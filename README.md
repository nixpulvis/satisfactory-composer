# Satisfactory Composer

Compose a [Satisfactory](https://www.satisfactorygame.com/) factory from your own blueprints. The app works out how many copies you need, the belts, the power and the raw items, and shows the factory in 3D. All of it runs in the browser, and your files stay on your computer.

- Add blueprint files of the game (`.sbp`), or use the example blueprints.
- Add single machines with a recipe, to think a production line through before you make a blueprint for it.
- Drag from the square of an input or an output to add the next blueprint or machine, or to connect two. An output can go to more than one: drag from it again, or press Connect another in the details.
- Set a rate, and the rest of the factory follows. The numbers that you set are green, in the graph too, and the others are worked out. A rate is the most that a blueprint makes in all, with what goes to the others. If they need less, it makes less, unless a sink takes the rest, or it goes out of an outpost to where nothing is connected yet. At the end of a line, the rate starts empty. Then the numbers that you set say how large the factory is: it uses all of a set rate or count. With only clock speeds, it has the whole copies that are the nearest to what one copy at the end of the line needs. With nothing set, it is that one copy.
- If several sources bring the same item to one input, the plan takes those that need the fewest machines. For another one, check Custom mix in the details and move the slider, such as to half of the Biomass from Wood and half from Leaves. The rates before it follow.
- A number that is not possible stays in its field, in red, and the field says why. If a count holds something back, the page names it.
- Each number that you set has a sign: at most (≤), exactly (=) or at least (≥). Press the sign in the field to change it. In an empty field, that also sets the number that the field shows. At most permits less, and nothing is made only to reach it. At least is always made, and more only when something needs it. What is left over goes to a container or a sink with room for it, and if it has nowhere to go, the machines wait. Count is how many are built, and Clock is how hard they run: a mine at exactly 100% runs in full, as long as its output has room. If machines have to wait, because too little comes in or too much is left, the card and the details show their efficiency in red, as the machines in the game do.
- Give a blueprint or a machine a higher clock speed, and it needs fewer copies. The page counts the Power Shards.
- Say how many nodes you have. If they are not enough, the miners get a higher clock speed, up to the one that you permit.
- Add extractors (mines, wells, pumps and resource wells) and outposts, and join them with belts, pipes and resource lines. Click the title in the details of an outpost to rename it. Move or rotate an outpost, and all that is in it goes with it.
- What joins two outposts takes a short way to the edge of its own outpost, and then goes around all others. A resource line begins and ends at the edges, and its length is what is between them.
- Stack the copies of a blueprint in rows, columns and floors. If one belt is not enough for a row, the copies stand in more rows, each with a belt of its own.
- Set Max belt to the fastest belt that you unlocked: press the last name at the top left, and it is under Layout. No belt of the plan is then faster than that. Rows get shorter, and more belts go side by side. If one copy needs more than such a belt carries, the page says so.
- Your order stays. Nothing else moves when you change a number or add something, unless a blueprint grows and needs the space. Then an outpost in the way moves as one piece. Press Reflow or Arrange to put things in order again. Arrange goes by name where two orders are equally good, thus the same factory always looks the same.
- Choose with one slider how the factory stands: compact, with short belts, or each chain in a lane of its own. The slider is in the settings that open from the word Reflow, with the mouse on it or a press. A setting moves nothing by itself: press Here or + Nested to use it. Reflow is there for a single blueprint or machine too, if it has several copies: it chooses their rows and floors.
- An open outpost always has an Output. Drag an output of a machine to it, and what is left of that item goes up and out of the outpost, also if other machines in there use some of it. The outpost then shows that output, to connect it outside. Set a rate for the end of the line in there, and a higher one than that needs for the machine: the rest goes out. Without a rate at the end, the line in there grows until it uses all of it, as with a sink.
- It always has an Input too. Drag an input of a machine or a container to it, and the outpost shows that input, to connect it outside. That of a container can be for any item: it gets the item that you connect outside. Or drag an output onto the card of an outpost. If nothing in there takes the item, it gets a new input, and inside you drag from the Input to where the item goes.
- A copy of an outpost keeps its name, its inputs and where they go. If that is only storage or sinks, the input is for any item until you connect it, unless you set a rate for the item.
- Open the details of the Input or the Output of an open outpost, or of the outpost itself, and under Inputs and Outputs set the most of an item that goes in or out. The factory uses all of a set input. A set output with nothing connected outside is made in full, beside what the others in the outpost need. With something connected, it is the most that goes there. A rate that holds something back is red, and the details say how much is needed.
- Each outpost in the factory has a color of its own, and the outposts in it have a shade near to that. It is the same in the graph, in the 3D view and in the way back. In the 3D view, the box of each blueprint and machine has the color of its outpost too. Blue is only for blueprints: the box of one that is in no outpost is blue.
- If things overlap in the 3D view, click again at the same spot to choose the next one there. Then drag to move it.
- Each outpost has its own settings for Reflow. A new one starts with those of the outpost or the plan that it is in. While an outpost is open, Reflow changes only what is in it, and the rest of the plan stays where it is. If the outpost then needs more space than there is, all of it goes to the nearest free place. Here puts in order only what is directly in the open outpost or plan, and moves each outpost in it as one piece, so an outpost that you arranged by hand stays as it is inside. + Nested shows only if there are such outposts, and puts in order what is in them too, and in the outposts in those, each with its own step. Check Disable reflow, and what is on that level stays where you put it, also with + Nested. An outpost in it has its own setting.
- Press Add automatically, and the page brings the rest of the line. If a machine that is there already can make an item beside its product, and that needs fewer machines, it makes all of it, and a sink takes the product that is too much. Extractors and sinks do not count as machines for this.
- Add generators, single or in a blueprint. They burn what you connect, and their output is in MW. The game does not save the fuel in a blueprint file, so choose it in the details. The way back at the top left shows how much power the plan needs, and how much its generators make.
- Send what is left over to an AWESOME Sink, if the game lets you sink it. A fluid that is left over becomes more of what is made from it, if that goes to a sink.
- Or send it to a Storage Container or a Dimensional Depot, for parts that you build with. What comes to a container goes on from its output: first to what needs it, and then to what takes the rest. If nothing brings an item to it that a machine takes from it, you fill it by hand, and its card says how much that is in a minute. A rate that you set there is the most that you put in. If the container has only one item, and that goes to only one depot, the depot stands on the container in 3D, with one lift between the two. A container has one output, so to connect something else beside the depot on top, check Industrial in its details: then it has two inputs and two outputs. Both take what is left over, or a rate that you set for each item, and then the factory makes that. If a sink takes the same item beside them, it gets only the overflow, and its belt is fast enough for when the storage is full. A container can also have a rate to fill it, on top of what goes on from it. The rates that you set after it come first, and a machine without a number gets what is left. A depot takes no more than its upload speed. That is 15/min in a new game, so choose in its details what you unlocked. It counts for all depots of the plan. Several items in one depot get equal shares of it, as a merger takes from its inputs in turn, and what one of them does not need goes to the others. An AWESOME Sink can ask for a rate of each item too, and for points/min: the items without a rate then bring the points, all with the same rate. Drag from "Any item" on one of these cards to choose what comes in. The details of an outpost and of the plan list what goes to the storage.
- Add the Space Elevator and choose its phase. Its card and its details say how long the phase takes with the parts that come in, and the details say it for each part. The slowest part decides. You can also set the time: the parts without a rate then come just fast enough for it, and the machines get that size. Add automatically brings the machines for all parts of the phase. If you choose another phase, the connections of parts that it does not need go away. The numbers are those of a normal game, without another cost multiplier.
- What you connect to one container, depot or sink comes together on one belt as early as it can, also in front of a resource line.
- Several items that leave one container share its belt. Where the belt parts, a Smart Splitter sorts them, or a Programmable Splitter if one output needs several rules. The details of a connection have the settings. A press on a belt in the 3D view chooses all that it carries there, and in its details you can go to one connection. If an item has no place to go, it stops the others on that belt, and the details of the container say so. They also say when full storage would do that later, with a button that sends the rest to a sink.
- Put a Conveyor Merger or a Conveyor Splitter between others, for example to bring miners with other settings on one belt. A merger has three inputs, and a splitter has three outputs. They keep nothing and change no rate. A splitter does not sort: it sends all its items to each output, and the details say so if that stops something. A Smart Splitter does: in its details, or with a connection, each of its three outputs gets an item, or Any item, Any Undefined or Overflow as in the game. A Priority Merger has a priority for each of its three inputs, High, Medium or Low as in the game: a lower one brings only what the higher ones can't. Where something left over, such as Silica from Alumina Solution, shares a merger with what others make, the merger warns, and one press puts it first. A pull to another input moves a belt there. They can be connected before anything comes in, and then all that comes later goes on. Behind a merger, a Smart Splitter sorts the items where the belt parts, as behind a container.
- See the graph, the 3D view, or both. The two are side by side in a wide window, and one above the other in a tall one. Press Both again to change that, and drag the line between them to give one more space. The browser remembers your last choice.
- A belt goes in at the other end of a row if that is shorter. The details then say which splitters to turn around in the blueprint.
- Press something to choose it, and drag to move it. The Details button at the top right opens its details, and so does a right click. In the graph, a right click on a connection removes it. While they are open, they show what you choose next. In the graph, the connections of what you chose have a color: green for its inputs, and red for its outputs. A connection between two that you chose is orange. In the details of a blueprint, Plan has the rates and the settings, and Build says what to make in the game: what to place and at which clock speed, the Power Shards and Somersloops for the machines, all buildings, with those in the blueprints apart from the others, and the belts to change in the blueprints. Mark there what is built. Press the last name at the top left for the same two parts of the whole plan. Its Plan lists the numbers that you set. Choose several blueprints to give them one clock speed.
- Put a machine, a blueprint, the Space Elevator or a whole outpost on standby with the key S or the button in the details, as with the standby switch of a machine in the game. It then makes nothing, takes nothing and needs no power, and its connections and its numbers stay for later. What only feeds it stops too. What needs its items gets them from the others, or stops. Containers, depots, mergers and splitters stop only with an outpost around them.
- Lock a machine, a whole outpost or all that you chose with the key L or the button in the details, as if you built it. Locked machines do what built machines do in the game. The count stays as it is now, and all that you set stays in force: a clock speed and an output, with their signs. Without a clock speed of your own, the machines keep the one that shows, such as 16.7%: set 100% first if they should have that. A clock speed of at least is the one of now, too. While what they make has a place to go, they run at their full clock speed: a container or a sink takes all of it, after what the other machines need. They make less only if too little comes in, or if nothing takes more: a machine, a rate of exactly or at most, or a depot without a container before it. Where a locked machine makes too little for all that take from it, its belts part as at a splitter in the game: each machine gets the same, until it has enough. A container or a sink there gets only what the machines leave, because a Smart Splitter with Overflow sends it. So a rate of at least at a container can get less, and the page says so. A machine that is not locked takes part with its planned size. A lock never makes machines that are not locked ask for more. So you can plan one line, lock it, and see how it feeds another one. Unlock it, and your own numbers come back.
- Use the keys that the buttons of the details show, such as R to rotate, Del to remove, and P and B for the two parts. Most of them work without the details too. Esc closes the details, as × does, then chooses nothing, and then goes back from an open blueprint or outpost, one level at a time.
- When the details open, the views keep their zoom and slide a little, so that what you chose, or the middle, stays in sight. They slide back when the details close.
- Ctrl+A (⌘A on a Mac) chooses all that the graph shows. In an open outpost, that is only what is in it.
- Copy, cut and paste with the usual keys, also from one plan to another. A copy keeps the connections between the blueprints that you chose together.
- Open a blueprint, as you open an outpost, to see its machines, what each one needs and makes, and one copy of it in 3D.
- Keep several plans in tabs. Click the name of the open tab to rename it. Drag a tab to move it; if there are more tabs than fit, a finger holds it for a moment first. Composer asks before a plan closes, unless it is empty, and Undo brings back one that you just closed.
- Open, save and share a plan with the buttons at the top left. A saved plan is a file on your computer.
- Share a plan with a link that has the whole plan in it. No server keeps it. Your own blueprint files can go along, or only their names. Then the link is short, and the other person adds the files. Each file goes to the blueprint with its name.

## Work on it

It needs Node 22.18 or newer.

```sh
npm install
npm run dev     # the app, with changes as you save them
npm test        # the checks, a build, and the tests in a browser
```

`npm run build` puts the app in `dist`. It is a folder of static files that works on any host. Each push to `master` that passes the tests goes to GitHub Pages: https://nixpulvis.com/satisfactory-composer/

Each open pull request from a branch of this repository has a live preview at `/pr-preview/pr-<number>/` there. A comment on the pull request has the link. Each preview keeps its own plans and settings in the browser, apart from the live app and from other previews. To test with a plan of the live app, save it there and open the file in the preview. A preview goes away when the pull request closes.

| Place                                                 | What it has                                                                                                         |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `src/plan.ts`                                         | The plan: what works, what is missing, and the order of the columns                                                 |
| `src/arrange.ts`                                      | Where the blueprints stand, from compact to one lane for each chain, and how many rows and floors their copies have |
| `src/stack.ts`                                        | The rows, columns and floors of the copies, with the lines between them                                             |
| `src/reflow.ts`, `src/worker.ts`, `src/background.ts` | All that takes long after a change. It runs in a worker, so that the page never waits for it                        |
| `src/ways.ts`, `src/router.ts`                        | The belts, pipes and resource lines between the blueprints                                                          |
| `src/strands.ts`                                      | How many belts or pipes a connection has, and which rows they join                                                  |
| `src/search.ts`                                       | The search of these lists, also with typos and short forms                                                          |
| `src/offers.ts`                                       | What a person can add, with one order and the same headings for all lists                                           |
| `src/machines.ts`                                     | The single machines, each with the belts and pipes for its recipe                                                   |
| `src/mixed.ts`                                        | The settings of the splitters on belts with several items                                                           |
| `src/mix.ts`                                          | The shares of several sources at one input                                                                          |
| `src/through.ts`, `src/stacked.ts`                    | What goes through a container, and the depot that stands on one                                                     |
| `src/power.ts`, `src/fuels.ts`                        | The power of generators as an output, and what the generators in a blueprint burn                                   |
| `src/junctions.ts`                                    | The mergers and splitters that a person puts between others                                                         |
| `src/smart.ts`                                        | The Smart Splitters of a person: the rules of their outputs, and the connections that follow from them              |
| `src/priority.ts`                                     | The Priority Mergers of a person: the priorities of their inputs, and which belt comes to which input               |
| `src/settle.ts`                                       | What each belt between mergers and splitters carries, also in balancers and loops                                   |
| `src/belts.ts`                                        | The fastest belt of a plan, and the mark that a rate needs                                                          |
| `src/mines.ts`, `src/sinks.ts`, `src/outposts.ts`     | What else is not a blueprint of the game                                                                            |
| `src/elevator.ts`                                     | The Space Elevator, its phases, and how long they take                                                              |
| `src/inside.ts`                                       | The machines in a blueprint, for when it is open                                                                    |
| `src/graph.ts`, `src/wires.ts`, `src/rows.ts`         | The graph, its lines, and the order of the inputs and outputs on its cards                                          |
| `src/tabs.ts`                                         | The tabs with the plans, and where the browser keeps them                                                           |
| `src/loaders.ts`                                      | The ways that blueprint files come in: from a plan, or from the person. Each one is a `BlueprintLoader`             |
| `src/missing.ts`                                      | What stands for a blueprint that a plan has only by its name                                                        |
| `src/main.ts`                                         | The page and the 3D view                                                                                            |
| `src/example`                                         | The example blueprints                                                                                              |
| `checks`, `tools/check.mjs`, `tools/browser-test.mjs` | The tests                                                                                                           |

## The library

Reading blueprints, drawing them, the recipes and the solver come from [satisfactory-engine](https://github.com/nixpulvis/satisfactory-engine). `package.json` names the exact commit that the app uses. To move to the newest one, or to one that you choose:

```sh
npm run update-library
npm run update-library -- <full commit hash>
```

To change both at the same time, run `npm link ../satisfactory-engine` here, and `npm run build` in the library after each change.

## The example

The example blueprints come from the [blueprint guide](https://github.com/nixpulvis/satisfactory-guide). After a change in the guide, make them again:

```sh
npm run example -- ../satisfactory-guide
```

This also writes the numbers of the guide to `checks/guide.json`, and `npm run check` compares what the app finds with them.

## License

MIT, see [LICENSE](LICENSE). The works of others in the app have their own licenses: [public/licenses.txt](public/licenses.txt).
