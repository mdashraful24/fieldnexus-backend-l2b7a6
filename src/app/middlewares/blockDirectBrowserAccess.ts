import type { NextFunction, Request, Response } from "express";
import httpStatus from "http-status";
import config from "../config";

const API_PREFIX = `/api/${config.field_nexus_api_version}`;

const ALLOWED_NAVIGATION_PATHS = new Set([`${API_PREFIX}/payments/callback`]);

export const blockDirectBrowserAccess = (
	req: Request,
	res: Response,
	next: NextFunction,
) => {
	if (ALLOWED_NAVIGATION_PATHS.has(req.path)) {
		return next();
	}

	const secFetchMode = req.get("sec-fetch-mode");
	const secFetchDest = req.get("sec-fetch-dest");
	const isNavigation =
		secFetchMode === "navigate" || secFetchDest === "document";

	if (isNavigation) {
		return res.status(httpStatus.NOT_FOUND).json({
			message: "Route not found",
			path: req.originalUrl,
			date: new Date(),
		});
	}

	next();
};
