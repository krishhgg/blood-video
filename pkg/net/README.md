# bvideo.net

Loads files from the web, once for a whole job. All workers get the same stored bytes, so the number of workers does not change the film. The render command loads pictures with it ([render.md](../../docs/render.md#pictures-from-the-web)). `fetch()` comes in a later pull request.

```blood
let loader = Loader.new(Config { allow_hosts: ["localhost:3000"] })
let places = loader.load([Request { url: "https://example.com/a.json" }], { => false })
match loader.get(places[0]) {
    .Loaded(answer) => use(answer.status, answer.body),
    .Failed(why) => tell(why.message),
}
loader.close()
```

## How it works

- **The computer's own libcurl** does the work, from version 7.73.0 of October 2020 on. We ship nothing of it. It is opened at the first address, so a film without one never needs it. If it is missing or too old, every address fails with a message that says so. There is no second way.
- **`c/net.c` declares what it calls** from [libcurl's public manual](https://curl.se/libcurl/c/), and takes no header file of curl. The manual gives no numbers for the options, so the library itself is asked for them by name.
- **The same request always gets the same answer,** also a failure. It is the same if the address without what follows a `#`, the headers in any order, `tries_again` and `most_bytes` are the same.
- **One thread at a time.** Put the loader behind a mutex. Then the first worker loads, and the others wait for the same answer. The requests of one call run side by side, up to six at a time, and `load` returns when all are done.
- **Three tries,** one and two seconds apart, if a host cannot be found or reached, does not answer in time or breaks off. With `tries_again` also for a status of 400 or higher. That is the number and the wait that we recorded for `<Img>` in Remotion 4.0.550. `fetch()` tries only once there. We try again, because a film should not depend on a short break.
- **A status such as 404 is an answer,** not a failure. The caller decides.
- `headers` are those of the last answer, with names in small letters. `set-cookie` is left out, as in a browser. The body is unpacked, so `content-encoding` and `content-length` do not describe it.
- **Not here:** the rule that a page may only read an answer of another server if that has an `access-control-allow-origin` header. The caller sees the headers and can warn.

## Safety

The code of a film decides what is loaded, so the loader does not trust it.

- **Only `https://` and only the public internet.** Every address that libcurl is about to connect to is checked against [IANA's](https://www.iana.org/assignments/iana-ipv4-special-registry) [lists](https://www.iana.org/assignments/iana-ipv6-special-registry). So a name that points to the own computer is caught too, and so is a redirect to it.
- **`allow_hosts`** makes an exception for one host and one port, also for `http://`. Without a port, it is 443 for `https://` and 80 for `http://`.
- **Certificates are always checked,** and no option turns that off.
- **Redirects:** at most 10, and each one follows the same rules. `Authorization` and `Cookie` do not go on to another scheme, host or port.
- **Limits:** 10 seconds to connect, 30 for an answer, 16 MiB for a body unless the request says something else, 500 MiB for all bodies, 1,000 addresses, 256 KiB of headers. A body counts after it was unpacked, and too much of it stops at the limit.
- **Messages never have** what follows a `?`, a header or a body. A key in the path of an address would be shown.
- **`shown_address()`** makes an address safe to print: also without a user name, a password and control characters, and cut after about 200 bytes.
- **A server that closes a connection cannot end the program.** The system sends the signal SIGPIPE for a write to such a connection, and libcurl [leaves it to its caller](https://curl.se/libcurl/c/threadsafe.html) in a program with threads. The C code keeps it away from the thread that loads. On macOS it switches it off for each connection.
- Cookies are not kept, and no `.netrc` file is read.

What is left: a film can send what it knows to any public host. For a film of a stranger there is `is_off`.

## Limits

- `GET` only.
- **No proxy.** A proxy from the environment is not used, because the check of the addresses would only see the proxy.
- A host must be written in ASCII, with other letters in their `xn--` form. In a script, `URL` does that.
- A user name in the address is an error.

## Tests

`blood test pkg/net` starts a small server on the own computer and never asks the web. It covers everything above but certificates. Those need a server with one, so we checked them by hand, with the same C code: on Ubuntu 24.04 arm64 with libcurl 8.5.0 in its OpenSSL and GnuTLS forms, with an own certificate authority, and with public servers whose certificate has expired, is for another host or signed by nobody. All three were refused. The guard against SIGPIPE was checked by hand too, with a `send()` that raises it at every call: 10 came through without the guard, and none with it. Its Blood test has a server that closes connections, but no signal came there without the guard either. macOS is not tested yet.
