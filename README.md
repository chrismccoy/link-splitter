# Link Splitter

This is a private link manager that gives you one short link which sends visitors to several different web addresses. You decide what share of visitors goes to each address, and the app keeps the split on target as visits come in. It is built for a single administrator, such as a marketer or site owner, who wants to divide traffic between pages and see how many visits each one received.

## Creating and Editing Links

- Create a short link by giving it a private name and one or more destination web addresses.
- Each new link gets its own random short code that visitors use to reach your destinations.
- Set what percentage of visitors should go to each destination.
- Turn on automatic mode to split visitors evenly across all destinations without typing numbers.
- Switch to manual mode to set each percentage yourself.
- Add up to 100 destinations to a single link.
- Remove a destination from a link, as long as at least one remains.
- Clear the new link form with a reset button and start over.
- Get a warning before saving if the percentages do not add up to 100.
- Get a warning before saving if the same destination address is entered twice.
- Get a clear message when a destination is not a valid web address or a name is missing.
- Rename a link or change its destinations and percentages at any time.
- Keep the visit counts for destinations you leave in place when you edit a link.
- The edit screen switches to manual mode on its own when a link's percentages are not evenly split.

## Visitor Redirects

- Visitors who open a short link are sent to one of its destinations automatically.
- Each visit goes to the destination that is furthest behind its target share, so the split stays close to your chosen percentages.
- Every visit is counted for the link as a whole and for the destination it was sent to.
- Archived links stop sending visitors anywhere and show a not found page instead.
- Unknown short codes show a friendly error page with a button to return to the dashboard.

## Dashboard and Visit Counts

- See all active links in one table, with the newest links first.
- View the total number of visits for each link.
- See every destination for a link along with its own visit count and percentage.
- See how long ago each link was created, such as "3 days ago".
- Open a short link or any destination in a new tab straight from the table.
- Copy a short link to your clipboard with one click, with a check mark to confirm it was copied.
- See a helpful prompt with a button to create your first link when the dashboard is empty.
- Get a confirmation message at the top of the page after each change you make.

## Archive

- Move a link to the archive instead of deleting it, so it stops working but keeps its history.
- View all archived links in their own table, with the most recently changed first.
- Restore an archived link to the dashboard so it starts working again.
- Permanently delete an archived link after a confirmation prompt warns that it cannot be undone.
- See a short note explaining the archive when it has no links in it.

## Accounts and Sign In

- Sign in to the admin area with a username and password.
- An administrator account is created automatically the first time the app runs, using a username and password set by the site owner.
- Stay signed in for up to one day between visits.
- Change your username from the settings page.
- Change your password from the settings page, which must be at least 5 characters long.
- Confirm your current password before any account change is saved.
- Sign out from any page using the link in the sidebar.

## Security and Privacy

- Only signed in administrators can view, create, change, archive, or delete links.
- Pages that need a sign in send visitors back to the login screen with a message.
- Repeated failed sign in attempts are blocked for 15 minutes after 10 tries.
- Passwords are stored in scrambled form so they cannot be read from the database.
- Deleting a link from the dashboard asks for confirmation and offers to archive it instead.
- Admin pages ask search engines not to list them in search results.

### Limiting the admin area by address

- Set `ADMIN_ALLOWED_IPS` to a comma-separated list of addresses and ranges, for example `203.0.113.4, 192.168.1.0/24, 2001:db8::/32`.
- Only those addresses can reach the login page, the dashboard, settings, the archive and the admin styles and scripts. Everyone else sees an "Access denied" page.
- Short links stay public: visitors from any address are still sent on to a destination, or see the not found page for unknown or archived links.
- Leave it empty to allow any address.
- It needs `TRUST_PROXY` set to a hop count of 1 or more, or another trusted-proxy value such as `true` or `loopback`, so the app can see the visitor's real address. Without it the app refuses to start.
- `true` trusts every hop, so use it only when the proxy overwrites `X-Forwarded-For`.
- This is only safe behind a reverse proxy that overwrites the `X-Forwarded-For` header. A proxy that passes along a header the visitor made up lets them pretend to be an allowed address.
- Tip: to reach the admin area through an SSH tunnel, add `127.0.0.1, ::1` to the list.
