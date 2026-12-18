"""Shared confirmation gate for command-line provider use."""


def flags(parser):
    parser.add_argument("--live", action="store_true", help="Allow requests to the configured provider")
    parser.add_argument("--yes", action="store_true", help="Confirm sending document excerpts and consuming quota")


def confirm(args, calls):
    print(f"Planned LLM calls: {calls} (validation and provider retries may add attempts)", flush=True)
    if not (args.live and args.yes):
        raise SystemExit("No calls made. Confirm with --live --yes to send document excerpts.")
