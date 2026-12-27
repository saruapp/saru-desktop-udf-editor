#!/bin/bash
if [ "$1" != upgrade ]; then
    rm -f '/usr/bin/${executable}'
fi
